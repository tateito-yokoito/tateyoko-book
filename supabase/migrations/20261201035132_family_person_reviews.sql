begin;
alter table family_private.profile_change_requests drop constraint profile_change_requests_field_name_check,
 add constraint profile_change_requests_field_name_check check(field_name in ('birth_year','death_year','family_name','given_name','archive_relation','archive_person','merge_person')),
 add column merge_target uuid references public.persons(id),
 add column graph_version text,
 add constraint merge_has_target check((field_name='merge_person')=(merge_target is not null));
create table family_private.person_dispositions (
 person_id uuid primary key references public.persons(id),
 request_id uuid unique not null references family_private.profile_change_requests(id),
 canonical_id uuid references public.persons(id),
 prior_relations jsonb not null,
 archived_at timestamptz not null default now(),
 check(person_id<>canonical_id)
);
alter table family_private.person_dispositions enable row level security;
revoke all on family_private.person_dispositions from public,anon,authenticated;
revoke delete on public.persons from authenticated;
create unique index one_pending_person_disposition on family_private.profile_change_requests(person_id)
 where status='pending' and field_name in ('archive_person','merge_person');

create function family_private.person_reviewers(source_id uuid,target_id uuid)
returns table(actor uuid,responsibility text) language sql stable security definer set search_path='' as $$
 with subjects as (select p.id,p.family_id from public.persons p where p.id in(source_id,target_id))
 select f.owner_user_id,'admin' from subjects s join public.families f on f.id=s.family_id
 union select l.user_id,s.id::text from subjects s join public.user_person_links l on l.person_id=s.id
 where l.role='self' and family_private.tree_member(s.family_id,l.user_id)
 union select c.registered_by,s.id::text from subjects s join family_private.tree_contributors c on c.person_id=s.id
 where family_private.tree_member(s.family_id,c.registered_by) and not exists(select 1 from public.user_person_links l where l.person_id=s.id and l.role='self');
$$;
create function family_private.person_graph_version(src uuid,dst uuid) returns text language sql stable security definer set search_path='' as $$
 select md5(concat_ws('/',
 (select string_agg(concat(p.id,p.xmin),',' order by p.id) from public.persons p where p.id in(src,dst)),
 (select string_agg(concat(r.id,r.xmin),',' order by r.id) from public.family_person_relations r where r.person_a_id in(src,dst) or r.person_b_id in(src,dst)),
 (select string_agg(concat(l.user_id,l.person_id,l.role),',' order by l.user_id,l.person_id,l.role) from public.user_person_links l where l.person_id in(src,dst))));
$$;
create function public.request_family_person_disposition(input_person uuid,input_target uuid default null,input_reason text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare src public.persons%rowtype; dst public.persons%rowtype; request uuid;
begin
 select * into src from public.persons where id=input_person;
 if not public.family_tree_person_visible(src.id) then raise exception '人物を確認できません' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext(src.family_id::text));
 if input_target is not null then
   select * into dst from public.persons where id=input_target;
   if dst.id=src.id or dst.family_id is distinct from src.family_id or not public.family_tree_person_visible(dst.id)
     then raise exception '統合先を確認してください'; end if;
 end if;
 if exists(select 1 from family_private.person_dispositions where person_id in(input_person,input_target))
 then raise exception '人物はすでに変更されています'; end if;
 insert into family_private.profile_change_requests(family_id,person_id,field_name,before_version,graph_version,before_value,after_value,reason,requested_by,merge_target)
 values(src.family_id,src.id,case when dst.id is null then 'archive_person' else 'merge_person' end,0,
 family_private.person_graph_version(src.id,dst.id),to_jsonb(src.display_name),
 to_jsonb(coalesce(dst.display_name,'家系図から削除')),coalesce(input_reason,''),auth.uid(),dst.id) returning id into request;
 insert into family_private.family_notifications(recipient_id,request_id,event)
 select distinct actor,request,'requested' from family_private.person_reviewers(src.id,dst.id) where actor<>auth.uid();
 return request;
end;
$$;
alter function public.decide_family_profile_change(uuid,boolean) rename to decide_relation_or_profile;
alter function public.decide_relation_or_profile(uuid,boolean) set schema family_private;
revoke all on function family_private.decide_relation_or_profile(uuid,boolean) from public,anon,authenticated;

create function public.decide_family_profile_change(input_request uuid,input_approve boolean)
returns text language plpgsql security definer set search_path='' as $$
declare r family_private.profile_change_requests%rowtype; edge public.family_person_relations%rowtype;
 a uuid; b uuid; pair uuid[]; outcome text; snapshot jsonb;
begin
 select * into r from family_private.profile_change_requests where id=input_request for update;
 if r.graph_version is null then return family_private.decide_relation_or_profile(input_request,input_approve); end if;
 if input_approve is null or auth.uid()=r.requested_by or not family_private.tree_member(r.family_id,auth.uid())
 or not exists(select 1 from family_private.person_reviewers(r.person_id,r.merge_target) where actor=auth.uid())
 then raise exception '承認権限がありません' using errcode='42501'; end if;
 if r.status<>'pending' then return r.status; end if;
 perform pg_advisory_xact_lock(hashtext(r.family_id::text));
 perform 1 from public.persons where id in(r.person_id,r.merge_target) order by id for update;
 if not input_approve then outcome:='denied';
 elsif not family_private.tree_member(r.family_id,r.requested_by)
   or family_private.person_graph_version(r.person_id,r.merge_target)<>r.graph_version
   or exists(select 1 from family_private.person_dispositions where person_id in(r.person_id,r.merge_target) or canonical_id=r.person_id)
 then outcome:='stale';
 else
   insert into family_private.change_votes(request_id,voter) values(r.id,auth.uid()) on conflict do nothing;
   if not exists(with votes as (
     select rv.* from family_private.person_reviewers(r.person_id,r.merge_target) rv join family_private.change_votes v on v.voter=rv.actor
      where v.request_id=r.id and v.voter<>r.requested_by)
     select from votes manager join votes subject on manager.actor<>subject.actor
      where manager.responsibility='admin' and subject.responsibility=r.person_id::text
      and (r.merge_target is null or exists(select from votes t where t.responsibility=r.merge_target::text)))
   then return 'pending'; end if;
   -- Keep a connected person's identity and its independent record permissions
   -- on the retained side. Distinct accounts require separate identity review.
   if r.merge_target is not null and exists(select from public.user_person_links where person_id=r.person_id and role='self')
   then raise exception '本人接続済みの人物を統合元にできません。本人接続を確認してください'; end if;
   select coalesce(jsonb_agg(to_jsonb(rel)),'[]'::jsonb) into snapshot from public.family_person_relations rel
    where rel.archived_at is null and r.person_id in(rel.person_a_id,rel.person_b_id);
   for edge in select * from public.family_person_relations where archived_at is null and r.person_id in(person_a_id,person_b_id) order by id for update loop
     if r.merge_target is null then update public.family_person_relations set archived_at=now() where id=edge.id;
     else
       a:=case when edge.person_a_id=r.person_id then r.merge_target else edge.person_a_id end;
       b:=case when edge.person_b_id=r.person_id then r.merge_target else edge.person_b_id end;
       if a=b then raise exception '統合で自己関係が生じます'; end if;
       if edge.relation_type='spouse' then pair:=array[least(a,b),greatest(a,b)];a:=pair[1];b:=pair[2]; end if;
       if exists(select from public.family_person_relations where family_id=r.family_id and person_a_id=a and person_b_id=b and relation_type=edge.relation_type
         and archived_at is null and spouse_end_reason is not distinct from edge.spouse_end_reason) then
         update public.family_person_relations set archived_at=now() where id=edge.id;
       else update public.family_person_relations set person_a_id=a,person_b_id=b where id=edge.id; end if;
     end if;
   end loop;
   insert into family_private.person_dispositions(person_id,request_id,canonical_id,prior_relations)
     values(r.person_id,r.id,r.merge_target,snapshot);
   outcome:='applied';
 end if;
 update family_private.profile_change_requests set status=outcome,decided_at=now(),decided_by=auth.uid(),
   applied_at=case when outcome='applied' then now() end where id=r.id;
 insert into family_private.family_notifications(recipient_id,request_id,event) values(r.requested_by,r.id,outcome);
 return outcome;
end;
$$;
create or replace function public.family_profile_change(input_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select (to_jsonb(r)-'graph_version') || jsonb_build_object('approvals',(select count(*) from family_private.change_votes v where v.request_id=r.id))
 from family_private.profile_change_requests r where r.id=input_request and family_private.tree_member(r.family_id,auth.uid())
 and (r.requested_by=auth.uid() or case when r.graph_version is not null then exists(select from family_private.person_reviewers(r.person_id,r.merge_target) where actor=auth.uid())
 when r.relation_id is not null then exists(select from family_private.relation_reviewers(r.relation_id) where actor=auth.uid())
 else auth.uid() in(select family_private.profile_reviewers(r.person_id,r.field_name)) end);
$$;
alter function public.read_family_tree_people(uuid) set schema family_private;
revoke all on function family_private.read_family_tree_people(uuid) from public,anon,authenticated;
create function public.read_family_tree_people(input_family uuid) returns setof jsonb language sql stable security definer set search_path='' as $$
 select person from family_private.read_family_tree_people(input_family) person
 where not exists(select from family_private.person_dispositions d where d.person_id=(person->>'id')::uuid);
$$;
create or replace function public.family_tree_person_visible(input_person uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.persons p where p.id=input_person and family_private.tree_member(p.family_id,auth.uid())
 and (not public.family_person_managed(p.id) or public.family_person_creator(p.id))
 and not exists(select from family_private.person_dispositions d where d.person_id=p.id));
$$;
create function family_private.guard_archived_tree_relation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(new.family_id::text));
 if new.archived_at is null and exists(select from family_private.person_dispositions where person_id in(new.person_a_id,new.person_b_id))
 then raise exception '人物が変更されています'; end if;
 return new;
end;
$$;
create trigger guard_archived_tree_relation before insert or update on public.family_person_relations for each row execute function family_private.guard_archived_tree_relation();
revoke all on function family_private.guard_archived_tree_relation(),family_private.person_graph_version(uuid,uuid),family_private.person_reviewers(uuid,uuid) from public,anon,authenticated;
revoke all on function public.request_family_person_disposition(uuid,uuid,text),public.decide_family_profile_change(uuid,boolean),public.read_family_tree_people(uuid) from public,anon;
grant execute on function public.request_family_person_disposition(uuid,uuid,text),public.decide_family_profile_change(uuid,boolean),public.read_family_tree_people(uuid) to authenticated;
commit;
