-- Existing operator checks and release boundary remain in force. No public import endpoint.
create or replace function book_studio.write_family(fid uuid, sid uuid, changes jsonb)
returns void language plpgsql set search_path='' as $$
declare r jsonb; k uuid; a uuid; b uuid;
begin
 for r in select jsonb_array_elements(changes) loop
   k:=(r->>'id')::uuid;
   if r->>'new'='graph' then
     insert into public.persons(id,family_id,display_name,birth_year)
       values(k,fid,r->>'display_name',(r->>'birth_year')::int);
   elsif r->>'new'='yes' then
     insert into public.persons(id,family_id,display_name,birth_year)
       values(k,fid,r->>'display_name',(r->>'birth_year')::int);
     a:=case r->>'role' when 'parent' then k when 'spouse' then least(k,sid) else sid end;
     b:=case when a=k then sid else k end;
     insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type)
       values(fid,a,b,case when r->>'role'='spouse' then 'spouse' else 'parent_child' end);
   else
     update public.persons set display_name=r->>'display_name',birth_year=(r->>'birth_year')::int,updated_at=now()
       where id=k and family_id=fid and (display_name is distinct from r->>'display_name' or birth_year is distinct from (r->>'birth_year')::int);
   end if;
 end loop;
 -- Materialize the private tree only after all its endpoints exist.
 -- UUID order is mandatory for spouses. Parent direction must never change.
 insert into public.family_person_relations(family_id,person_a_id,person_b_id,relation_type,parentage_kind)
 select fid, case when e.relation_type='spouse' then least(e.person_a_id,e.person_b_id) else e.person_a_id end,
   case when e.relation_type='spouse' then greatest(e.person_a_id,e.person_b_id) else e.person_b_id end,
   e.relation_type,e.parentage_kind
 from jsonb_array_elements(changes) p
 cross join lateral jsonb_to_recordset(p->'tree_links')
    e(person_a_id uuid, person_b_id uuid, relation_type text, parentage_kind text);
end $$;

create or replace function book_studio.family_setup(pid uuid, recipient uuid, edit jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.book_projects; d book_studio.drafts; people jsonb; rel jsonb; original jsonb; r jsonb; k uuid; yr int; nm text; staff boolean;
begin
 if auth.uid() is null or auth.uid()=recipient or pid is null or recipient is null then raise insufficient_privilege;end if;
 staff:=false;
 if not staff and not exists(select from public.admin_users where user_id=auth.uid() and is_active and role in ('operator','owner')) then raise insufficient_privilege;end if;
 select * into strict b from public.book_projects where id=pid and owner_user_id=recipient and production_method_v2='interview_staff' and status='active' and access_status='paid' for update;
 select * into strict d from book_studio.drafts where project=pid and account=recipient and subject=b.subject_person_id for update;
 if public.experience_data_allowed(pid,false) is not true or (d.stage='released' and not staff) or not exists(select from public.user_person_links where user_id=recipient and person_id=d.subject and role='self') then raise insufficient_privilege;end if;
 perform 1 from public.persons where family_id=b.family_id order by id for update;
 select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'birth_year',birth_year,'gender',gender,'is_deceased',is_deceased,'updated',updated_at) order by id) into original from public.persons where family_id=b.family_id;
 if not exists(select from public.persons where id=d.subject and family_id=b.family_id) then raise insufficient_privilege;end if;
 if d.family_setup->'base' is not null and original<>d.family_setup->'base' then raise exception '家族情報が更新されています。再確認してください';end if;
 people:=coalesce(d.family_setup->'people',original);
 if edit is not null then
   if d.stage='ready' or (edit->>'revision')::int is distinct from d.revision or edit->'base' is distinct from original then raise exception '編集状態が変わりました。開き直してください';end if;
   if edit ? 'setup' then
     if d.stage<>'editing' or jsonb_typeof(edit->'setup') is distinct from 'object' or octet_length((edit->'setup')::text)>200000 then raise exception '制作中の家族設定を確認してください';end if;
     perform book_studio.check_setup(pid,people,edit->'setup');
     insert into book_studio.events values(pid,auth.uid(),'family_setup',d.revision+1,now(),d.family_setup->'setup');
     update book_studio.drafts set revision=revision+1,family_setup=family_setup||jsonb_build_object('base',original,'people',people,'setup',edit->'setup') where project=pid returning * into d;
   else
   nm:=btrim(edit->>'name');yr:=nullif(edit->>'year','')::int;k:=(edit->>'id')::uuid;
   if coalesce(length(nm),0) not between 1 and 100 or yr not between 1 and extract(year from current_date) then raise exception '表示名・生年を確認してください';end if;
   if k is null then
     if coalesce(edit->>'role','') not in ('spouse','parent','child') then raise exception '続柄を選んでください';end if;
     k:=gen_random_uuid();
     people:=people||jsonb_build_object('id',k,'new','yes','role',edit->>'role');
   elsif not exists(select from jsonb_array_elements(people) x where (x->>'id')::uuid=k) then raise insufficient_privilege;end if;
   select jsonb_agg(case when (x->>'id')::uuid=k then x||jsonb_build_object('display_name',nm,'birth_year',yr) else x end) into people from jsonb_array_elements(people) x;
   insert into book_studio.events values(pid,auth.uid(),'family_edit',d.revision+1,now(),coalesce(d.family_setup->'people',original));
   update book_studio.drafts set revision=revision+1,family_setup=family_setup||jsonb_build_object('base',original,'people',people),
     doc=case when k=d.subject then doc||jsonb_build_object('displayName',nm) else doc end where project=pid returning * into d;
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'person_a_id',person_a_id,'person_b_id',person_b_id,'relation_type',relation_type,'spouse_end_reason',spouse_end_reason,'parentage_kind',parentage_kind)),'[]') into rel from public.family_person_relations where family_id=b.family_id and archived_at is null;
 -- tree_links is seeded privately. RPC edits only accept names and years.
 select rel || coalesce(jsonb_agg(edge),'[]'::jsonb) into rel
 from jsonb_array_elements(people) p cross join lateral jsonb_array_elements(p->'tree_links') edge;
 insert into book_studio.events values(pid,auth.uid(),'family_open',d.revision,now(),null);
 return jsonb_build_object('locked',case when d.locked is not null then jsonb_build_object('title',d.locked->>'title','seconds',d.locked->'seconds') end,'self',d.subject,'setup',coalesce(d.family_setup->'setup','{}'::jsonb),'people',people,'relations',rel,'stage',d.stage,'revision',d.revision,'base',original);
end $$;
