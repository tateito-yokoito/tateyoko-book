create schema book_studio;
revoke all on schema book_studio from public,anon,authenticated;
create table book_studio.drafts(
 project uuid primary key references public.book_projects on delete cascade,
 account uuid not null, subject uuid not null, baseline jsonb not null,
 stage text not null default 'editing' check(stage in ('editing','ready','released')),
 revision int not null default 1, doc jsonb not null default '{}'
);
create table book_studio.events(
 project uuid, actor uuid not null, action text not null, revision int not null,
 at_time timestamptz not null default now(), previous jsonb
);
alter table book_studio.drafts enable row level security;
alter table book_studio.events enable row level security;
alter table book_studio.drafts add column locked jsonb;
alter table book_studio.drafts add column initial_questions jsonb;
create function book_studio.questions(pid uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by id),'[]') from public.user_questions q where book_project_id=pid
$$;
create function book_studio.guard_edit() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 pid:=case when tg_op='DELETE' then old.book_project_id else new.book_project_id end;
 if pid is not null and exists(select from book_studio.drafts where project=pid and stage<>'released') then
   perform 1 from public.book_projects where id=pid and production_method_v2='interview_staff' for update;
   if found and exists(select from book_studio.drafts where project=pid and stage<>'released')
     then raise exception '運営が制作中です'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['answers','user_questions','media_assets','book_cover_settings','book_work_manifests','answer_text_drafts']
 loop
 if exists(select from information_schema.columns where table_schema='public' and table_name=t and column_name='book_project_id') then
 execute format('create trigger studio_draft_freeze before insert or update or delete on public.%I for each row execute function book_studio.guard_edit()',t);
 end if;
 end loop;
end $$;
create function public.studio_status(pid uuid) returns text language sql stable security definer set search_path='' as $$
 select d.stage from book_studio.drafts d join public.book_projects p on p.id=d.project
 where p.id=pid and p.owner_user_id=auth.uid() and p.owner_user_id=d.account
$$;
create function public.studio_desk(account_id uuid,cmd text default 'list',pid uuid default null,rev int default null,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); p public.book_projects; d book_studio.drafts; prior jsonb;
 s jsonb; m jsonb; i int:=0; base jsonb;
begin
 if actor=account_id or not exists(select from public.admin_users where user_id=actor and is_active and role in ('owner','operator')) then raise insufficient_privilege; end if;
 if cmd='list' then
 return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'name',x.display_name,'stage',coalesce(w.stage,'new'),'revision',w.revision))
 from public.book_projects b join public.persons x on b.subject_person_id=x.id left join book_studio.drafts w on b.id=w.project
 where b.owner_user_id=account_id and b.production_method_v2='interview_staff' and b.access_status='paid' and b.status='active'),'[]');
 end if;
 select * into p from public.book_projects where id=pid and owner_user_id=account_id and production_method_v2='interview_staff' and access_status='paid' and status='active' for update;
 if not found or p.subject_person_id is null or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege; end if;
 select jsonb_build_object('name',display_name,'updated',updated_at,'family',family_id) into base from public.persons where id=p.subject_person_id and family_id=p.family_id;
 if base is null then raise exception '対象者を確認してください'; end if;
 select * into d from book_studio.drafts where project=pid for update;
 if cmd='start' and d.project is null then
   if exists(select from public.answers where book_project_id=pid) or exists(select from public.answer_text_drafts where book_project_id=pid) or exists(select from public.answer_recording_attempts where book_project_id=pid)
      or exists(select from public.book_cover_settings where book_project_id=pid) or exists(select from public.book_work_manifests where book_project_id=pid)
      or exists(select from public.media_assets where book_project_id=pid)
   then raise exception '既存の制作内容があります。統合の確認が必要です'; end if;
   insert into book_studio.drafts(project,account,subject,baseline,initial_questions) values(pid,account_id,p.subject_person_id,base,book_studio.questions(pid)) returning * into d;
 elsif d.project is null or d.account<>account_id or d.subject<>p.subject_person_id or d.stage='released' then raise exception '代行対象を再確認してください';
 elsif cmd='open' then null;
 elsif rev is distinct from d.revision or (cmd<>'cancel' and base<>d.baseline) then raise exception '変更があります。画面を開き直し、対象者と版を確認してください';
 elsif cmd='save' and d.stage='editing' then
   if coalesce(jsonb_array_length(payload->'stories'),0) not between 1 and 200 or coalesce(btrim(payload->>'title'),'')='' or octet_length(payload::text)>3000000 then raise exception '原稿の形式を確認してください'; end if;
   prior:=d.doc;d.doc:=payload;
 elsif cmd='edit' and d.stage='ready' then d.stage:='editing';
 elsif (cmd='ready' and d.stage='editing') then
   if coalesce(jsonb_array_length(d.doc->'stories'),0)=0 then raise exception '原稿がありません'; end if;
   if d.doc->>'coverPath' is not null and not exists(select from storage.objects where bucket_id='photos' and name=d.doc->>'coverPath' and name like 'interview-work/'||pid::text||'/%') then raise exception '表紙写真がありません'; end if;
   d.stage:='ready';
   for s in select value from jsonb_array_elements(d.doc->'stories') loop
     i:=i+1;
     if coalesce(btrim(s->>'question'),'')='' or coalesce(btrim(s->>'body'),'')='' or coalesce(jsonb_array_length(s->'audio'),0)<1
       or (s->>'body') ~ '〔[^〕]*確認待ち[^〕]*〕' or s ? 'private' or s ? 'locked' then raise exception '第%話の本文・公開範囲・肉声を確認してください',i;end if;
     for m in select value from jsonb_array_elements((s->'audio')||coalesce(s->'photos','[]')) loop
       if not exists(select from storage.objects o where o.name=m->>'path' and o.name like 'interview-work/'||pid::text||'/%' and o.bucket_id=(case when o.name like '%.m4a' then 'audio' else 'photos' end) and (case when s->'audio' @> jsonb_build_array(m) then o.name like '%.m4a' else o.name like '%.jpg' end) and (o.metadata->>'size')::bigint>0) then raise exception '第%話の素材がありません',i;end if;
     end loop;
   end loop;
 else raise exception '操作と制作状態が一致しません';end if;
 if cmd not in ('open','start') then
   update book_studio.drafts set revision=revision+1,doc=d.doc,stage=d.stage where project=pid returning * into d;
 end if;
 insert into book_studio.events values(pid,actor,cmd,d.revision,now(),prior);
 return jsonb_build_object('canRelease',exists(select from public.admin_users where user_id=actor and is_active and role='owner'),'id',pid,'stage',d.stage,'revision',d.revision,'doc',d.doc,'name',base->>'name');
end $$;
revoke all on function public.studio_desk(uuid,text,uuid,int,jsonb),public.studio_status(uuid) from public,anon;
grant execute on function public.studio_desk(uuid,text,uuid,int,jsonb),public.studio_status(uuid) to authenticated;

alter table book_studio.drafts add column if not exists family_setup jsonb not null default '{}';
create or replace function book_studio.write_family(fid uuid, sid uuid, changes jsonb)
returns void language plpgsql set search_path='' as $$
declare r jsonb; k uuid; a uuid; b uuid;
begin
 for r in select jsonb_array_elements(changes) loop
   k:=(r->>'id')::uuid;
   if r->>'new'='yes' then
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
end $$;
revoke all on function book_studio.write_family(uuid,uuid,jsonb) from public,anon,authenticated;

create or replace function book_studio.check_setup(pid uuid,people jsonb,extras jsonb)
returns void language plpgsql set search_path='' as $$
declare item jsonb; k text;
begin
 if jsonb_typeof(extras->'groups') is distinct from 'array' or jsonb_typeof(extras->'rings') is distinct from 'array'
    or jsonb_typeof(extras->'portraits') is distinct from 'object' or jsonb_array_length(extras->'rings')>3 or jsonb_array_length(extras->'groups')>20 then raise exception '家族設定の形式を確認してください';end if;
 for item in select jsonb_array_elements(extras->'rings') loop
   if coalesce(length(btrim(item->>'title')),0) not between 1 and 500 or coalesce(length(btrim(item->>'body')),0)=0 then raise exception '年輪の見出しと本文を入力してください';end if;
 end loop;
 for item in select jsonb_array_elements(extras->'groups') loop
   if coalesce(length(btrim(item->>'name')),0) not between 1 and 80 or coalesce(jsonb_array_length(item->'ids'),0)=0 then raise exception '家族グループの名前と表示する人を選んでください';end if;
   for k in select jsonb_array_elements_text(item->'ids') loop
     if not exists(select from jsonb_array_elements(people) p where p->>'id'=k) then raise insufficient_privilege;end if;
   end loop;
 end loop;
 for k in select jsonb_object_keys(extras->'portraits') loop
   if not exists(select from jsonb_array_elements(people) p where p->>'id'=k)
     or not exists(select from storage.objects where bucket_id='family-person-portraits' and name=extras->'portraits'->>k
       and name ~ ('^'||pid::text||'/'||k||'/interview-[a-f0-9-]{36}[.]jpg$') and metadata->>'mimetype'='image/jpeg' and (metadata->>'size')::bigint>0) then raise exception '顔写真と案件を確認してください';end if;
 end loop;
end $$;
revoke all on function book_studio.check_setup(uuid,jsonb,jsonb) from public,anon,authenticated;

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
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'person_a_id',person_a_id,'person_b_id',person_b_id,'relation_type',relation_type,'spouse_end_reason',spouse_end_reason)),'[]') into rel from public.family_person_relations where family_id=b.family_id and archived_at is null;
 insert into book_studio.events values(pid,auth.uid(),'family_open',d.revision,now(),null);
 return jsonb_build_object('locked',case when d.locked is not null then jsonb_build_object('title',d.locked->>'title','seconds',d.locked->'seconds') end,'self',d.subject,'setup',coalesce(d.family_setup->'setup','{}'::jsonb),'people',people,'relations',rel,'stage',d.stage,'revision',d.revision,'base',original);
end $$;
revoke all on function book_studio.family_setup(uuid,uuid,jsonb) from public,anon;
create or replace function public.studio_family(pid uuid,recipient uuid,edit jsonb default null)
returns jsonb language sql security definer set search_path='' as $$ select book_studio.family_setup(pid,recipient,edit) $$;
revoke all on function public.studio_family(uuid,uuid,jsonb) from public,anon;
grant execute on function public.studio_family(uuid,uuid,jsonb) to authenticated;
create or replace function book_studio.portrait_access(path text,writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
 select from book_studio.drafts d join public.book_projects b on b.id=d.project
 where d.project::text=split_part(path,'/',1) and b.status='active' and b.owner_user_id=d.account
 and b.access_status='paid' and b.production_method_v2='interview_staff'
 and d.stage in ('editing','ready') and (not writing or d.stage='editing')
 and path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/interview-[a-f0-9-]{36}[.]jpg$'
 and (d.subject::text=split_part(path,'/',2) or exists(select from public.persons x where x.family_id=b.family_id and x.id::text=split_part(path,'/',2))
 or exists(select from jsonb_array_elements(d.family_setup->'people') x where x->>'id'=split_part(path,'/',2)))
 and (exists(select from public.admin_users where user_id=auth.uid() and is_active and role in ('owner','operator'))))
$$;
revoke all on function book_studio.portrait_access(text,boolean) from public,anon;
grant execute on function book_studio.portrait_access(text,boolean) to authenticated;
drop policy if exists studio_portrait_insert on storage.objects;
create policy studio_portrait_insert on storage.objects for insert to authenticated
 with check (bucket_id='family-person-portraits' and book_studio.portrait_access(name,true));
drop policy if exists studio_portrait_read on storage.objects;
create policy studio_portrait_read on storage.objects for select to authenticated
 using (bucket_id='family-person-portraits' and not storage.allow_any_operation(array['object.sign','object.sign_many']) and book_studio.portrait_access(name,false));
create or replace function public.studio_release(pid uuid,rev int,recipient uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 b public.book_projects; d book_studio.drafts; s jsonb; m jsonb; n integer:=0;
 extras jsonb; g uuid; member text; slot int:=0;
 aid uuid; qid text; uq uuid; info jsonb; total int:=0; count_audio int:=0;
begin
 if auth.uid()=recipient or not exists(select from public.admin_users where user_id=auth.uid() and role='owner' and is_active) or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege;end if;
 select * into b from public.book_projects where id=pid and owner_user_id=recipient and status='active'
    and production_method_v2='interview_staff' and access_status='paid' for update;
 if not found or not exists(select from public.admin_users where user_id=auth.uid() and role='owner' and is_active) or public.experience_data_allowed(pid,false) is not true then raise insufficient_privilege;end if;
 select * into d from book_studio.drafts where project=pid and account=recipient and subject=b.subject_person_id
    and stage='ready' and revision=rev for update;
 if not found then raise exception '引き渡し済み、または準備完了の版が変わりました';end if;
 perform 1 from public.persons where id=d.subject and family_id=b.family_id and updated_at is not distinct from (d.baseline->>'updated')::timestamptz for update;
 if not found or exists(select from public.answers where book_project_id=pid)
    or book_studio.questions(pid) is distinct from d.initial_questions or exists(select from public.answer_text_drafts where book_project_id=pid) or exists(select from public.answer_recording_attempts where book_project_id=pid)
    or exists(select from public.book_cover_settings where book_project_id=pid)
    or exists(select from public.book_work_manifests where book_project_id=pid)
    or exists(select from public.media_assets where book_project_id=pid)
 then raise exception '既存データかプロフィールの変更があります';end if;
 if (d.doc->'ids' is not null and
   d.doc->'ids'<>(select jsonb_agg(value->'id' order by j) from jsonb_array_elements(d.doc->'stories') with ordinality f(value,j)))
 then raise exception '表紙写真または収録範囲の個別設定を確認してください';end if;
 if not exists(select from public.experience_contracts c join public.commerce_orders o on o.id=c.order_id
 where c.book_project_id=pid and c.subject_person_id=d.subject and o.status='paid' and o.book_project_id=pid and c.refund_confirmed_at is null
 and c.payment_confirmed_at is not null and not exists(select from public.experience_refund_requests r where r.order_id=c.order_id))
 then raise exception '契約または返金状況を確認してください';end if;
 update book_studio.drafts set stage='released',revision=revision+1 where project=pid;
 if exists(select from public.user_questions where book_project_id=pid and (sequence_order not between 1 and 9999 or question_id like 'INTERVIEW_SLOT_%')) then raise exception '既存の質問を確認してください';end if;
 update public.user_questions set sequence_order=sequence_order+10000 where book_project_id=pid;
 for s in select value from jsonb_array_elements(d.doc->'stories') loop
   n:=n+1; qid:='INTERVIEW_SLOT_'||n;
   if s ? 'private' or s ? 'locked' or coalesce(s->>'include','true')<>'true' then raise exception '本人限定の語りを除外してください';end if;
   insert into public.questions(id,sequence_order,content,is_active)
    values(qid,900000+n,'インタビュー '||n,false) on conflict(id) do nothing;
   info:=jsonb_build_object('interview',true,'theme_code',s->>'themeCode','theme_label',s->>'themeLabel',
    'theme_order',s->'themeOrder','include_in_book_body',true,'book_wording_adjusted',true);
   insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,is_active,custom_question_text,question_text_snapshot,chapter,chapter_title_snapshot,status,source_type,answered_at,meta_json)
    values(recipient,pid,qid,n,true,s->>'question',s->>'question',s->>'themeLabel',s->>'themeLabel','answered','master',now(),info) returning id into uq;
   insert into public.answers(user_id,book_project_id,user_question_id,question_id,sequence_order,transcript_edited,transcript_readable,speaker_person_id,subject_person_id,meta_json)
    values(recipient,pid,uq,qid,n,s->>'body',s->>'body',d.subject,d.subject,info) returning id into aid;
   count_audio:=count_audio+jsonb_array_length(s->'audio');
   for m in select value from jsonb_array_elements((s->'audio')||coalesce(s->'photos','[]')) loop
     if not exists(select from storage.objects o where o.bucket_id=(case when o.name like '%.m4a' then 'audio' else 'photos' end) and o.name like 'interview-work/%' and o.name=m->>'path'
       and split_part(o.name,'/',2)=pid::text and (o.metadata->>'size')::bigint>0) then raise exception '素材が不足しています';end if;
   end loop;
   insert into public.media_assets(answer_id,user_id,asset_type,storage_path,is_primary,book_project_id,family_id,person_id,meta_json,created_at)
    select aid,recipient,case when j<=jsonb_array_length(s->'audio') then 'audio' else 'photo' end,v->>'path',j=1,pid,b.family_id,d.subject,
    jsonb_build_object('book_layout',v->'layout','width',v->'width','height',v->'height','duration_seconds',v->'seconds'),now()+j*interval '1 millisecond'
    from jsonb_array_elements((s->'audio')||coalesce(s->'photos','[]')) with ordinality t(v,j);
 end loop;
 if n=0 or count_audio<n then raise exception '肉声と本文を確認してください';end if;
 insert into public.book_cover_settings(book_project_id,title,subtitle,footer_text,cover_style,print_color,paper_layout,include_web_book_qr,cover_photo_path,cover_photo_transform)
 values(pid,d.doc->>'title',coalesce(d.doc->>'subtitle',''),coalesce(d.doc->>'footerText',''),'print',coalesce(nullif(d.doc->>'color',''),'#a9bcb6'),'{"version":"photo-first-v1"}',false,d.doc->>'coverPath',coalesce(nullif(d.doc->'transform','null'::jsonb),'{}'));
 update public.book_projects set onboarding_status='completed',onboarding_completed_at=now(),current_onboarding_user_question_id=null,title=d.doc->>'title' where id=pid;
 if d.family_setup ? 'people' then
   perform 1 from public.persons where family_id=b.family_id order by id for update;
   if (select jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'birth_year',birth_year,'gender',gender,'is_deceased',is_deceased,'updated',updated_at) order by id) from public.persons where family_id=b.family_id) is distinct from d.family_setup->'base' then
     raise exception '家族情報が更新されています。再確認してください';
   end if;
   perform book_studio.write_family(b.family_id,d.subject,d.family_setup->'people');
   extras:=d.family_setup->'setup';
   if extras is not null then
     perform book_studio.check_setup(pid,d.family_setup->'people',extras);
     if not exists(select from public.families where id=b.family_id and owner_user_id=recipient) then raise insufficient_privilege;end if;
     for member in select jsonb_object_keys(extras->'portraits') loop
       update public.persons set portrait_storage_path=extras->'portraits'->>member,updated_at=now() where id=member::uuid and family_id=b.family_id and portrait_storage_path is null;
       if not found then raise exception 'すでに顔写真があります';end if;
     end loop;
     for m in select jsonb_array_elements(extras->'groups') loop
       if exists(select from family_private.sharing_groups where family_id=b.family_id and name=btrim(m->>'name')) then raise exception '同じ名前のグループがあります';end if;
       insert into family_private.sharing_groups(family_id,name,created_by) values(b.family_id,btrim(m->>'name'),recipient) returning id into g;
       insert into family_private.sharing_group_members(group_id,user_id,is_admin) values(g,recipient,true);
       insert into family_private.sharing_group_display_people(group_id,person_id) select distinct g,value::uuid from jsonb_array_elements_text(m->'ids');
     end loop;
     for m in select jsonb_array_elements(extras->'rings') loop
       select i into slot from generate_series(1,3) i where not exists(select from public.family_free_stories where person_id=d.subject and question_slot=i) order by i limit 1;
       if slot is null then raise exception '年輪の空きがありません。既存の語りを確認してください';end if;
       insert into public.family_free_stories(family_id,person_id,question_slot,question_key,question_text,body,visibility,created_by)
         values(b.family_id,d.subject,slot,'interview_'||pid||'_'||slot,m->>'title',m->>'body','private',recipient) returning id into g;
       if not exists(select from public.family_free_stories where id=g and visibility='private') then raise exception '本人限定にできません';end if;
     end loop;
   end if;
   update book_studio.drafts set family_setup='{}' where project=pid;
 end if;
 if d.locked is not null then
   if not exists(select from public.user_person_links where user_id=recipient and person_id=d.subject and role='self')
     or not exists(select from public.families where id=b.family_id and owner_user_id=recipient)
     or not exists(select from storage.objects where bucket_id='audio' and name=d.locked->>'path'
       and name like recipient::text||'/'||(d.locked->>'id')||'/studio-%.mp4' and (metadata->>'size')::int>0)
     then raise exception '本人限定の音声または対象者を確認してください';end if;
   select i into slot from generate_series(1,3) i where not exists(select from public.family_free_stories where person_id=d.subject and question_slot=i) order by i limit 1;
   if slot is null then raise exception '本人限定の年輪の空きがありません';end if;
   g:=(d.locked->>'id')::uuid;
   insert into public.family_free_stories(id,family_id,person_id,question_slot,question_key,question_text,body,visibility,created_by)
     values(g,b.family_id,d.subject,slot,'interview_'||pid||'_private',d.locked->>'title',d.locked->>'body','private',recipient);
   insert into public.family_free_story_media(story_id,storage_bucket,storage_path,asset_type,uploaded_by,duration_seconds)
     values(g,'audio',d.locked->>'path','audio',recipient,(d.locked->>'seconds')::int);
   if not exists(select from public.family_free_stories where id=g and visibility='private') then raise exception '本人限定の設定を確認してください'; end if;
 end if;
 if nullif(btrim(d.doc->>'displayName'),'') is not null then
   update public.persons set display_name=btrim(d.doc->>'displayName') where id=d.subject;
 end if;
 insert into book_studio.events values(pid,auth.uid(),'release',rev+1,now(),null);
 return jsonb_build_object('stage','released','stories',n,'audio',count_audio);
end $$;

revoke all on function public.studio_release(uuid,int,uuid) from public,anon;
grant execute on function public.studio_release(uuid,int,uuid) to authenticated;

-- Unpublished files use reserved paths in the same private buckets as their final links.
create function book_studio.media_access(bucket text, path text, writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select from book_studio.drafts d join public.book_projects b on b.id=d.project and b.owner_user_id=d.account and b.subject_person_id=d.subject
   where d.project::text=split_part(path,'/',2) and b.status='active' and b.access_status='paid' and b.production_method_v2='interview_staff'
    and path ~ '^interview-work/[a-f0-9-]{36}/[a-f0-9-]{36}[.](m4a|jpg)$'
    and bucket=case when path like '%.m4a' then 'audio' else 'photos' end
    and ((d.stage in ('editing','ready') and (not writing or d.stage='editing') and auth.uid()<>d.account
      and exists(select from public.admin_users where user_id=auth.uid() and is_active and role in ('owner','operator')))
    or (d.stage='released' and not writing and d.account=auth.uid() and exists(select from public.media_assets where book_project_id=d.project and storage_path=path)))
 )
$$;
create function book_studio.ring_access(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from book_studio.drafts d join public.family_free_stories s on s.id::text=d.locked->>'id'
   where d.locked->>'path'=path and d.stage='released' and d.account=auth.uid() and s.created_by=d.account and s.person_id=d.subject)
$$;
revoke all on all functions in schema book_studio from public,anon,authenticated;
grant execute on function book_studio.media_access(text,text,boolean),book_studio.ring_access(text),book_studio.portrait_access(text,boolean) to authenticated,anon;
create policy studio_read on storage.objects for select to authenticated using
 (bucket_id in ('audio','photos') and name like 'interview-work/%' and book_studio.media_access(bucket_id,name,false));
create policy studio_write on storage.objects for insert to authenticated with check
 (bucket_id in ('audio','photos') and name like 'interview-work/%' and book_studio.media_access(bucket_id,name,true));
create policy studio_locked_read on storage.objects for select to authenticated using (bucket_id='audio' and split_part(name,'/',3) like 'studio-%.mp4' and book_studio.ring_access(name));
create policy studio_private on storage.objects as restrictive for select to authenticated,anon using
 (case when bucket_id in ('audio','photos') and name like 'interview-work/%' then book_studio.media_access(bucket_id,name,false)
 when bucket_id='audio' and split_part(name,'/',3) like 'studio-%.mp4' then book_studio.ring_access(name)
 else true end);
-- Seed only from the trusted operator import, never from an end-user session.
create function public.studio_import(pid uuid, recipient uuid, order_id_in uuid, contents jsonb, ring jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.book_projects; base jsonb; item jsonb;
begin
 select * into strict b from public.book_projects where id=pid and owner_user_id=recipient and status='active'
   and production_method_v2='interview_staff' and access_status='paid' for update;
 if not exists(select from public.commerce_orders o join public.experience_contracts c on c.order_id=o.id
    where o.id=order_id_in and o.status='paid' and o.book_project_id=pid and c.book_project_id=pid and c.subject_person_id=b.subject_person_id
     and c.payment_confirmed_at is not null and c.refund_confirmed_at is null)
    or exists(select from public.experience_refund_requests where order_id=order_id_in)
    or exists(select from public.answers where book_project_id=pid)
    or exists(select from public.answer_text_drafts where book_project_id=pid)
    or exists(select from public.answer_recording_attempts where book_project_id=pid)
    or exists(select from public.book_cover_settings where book_project_id=pid)
    or exists(select from public.media_assets where book_project_id=pid)
    or exists(select from public.book_work_manifests where book_project_id=pid)
    or not exists(select from public.user_person_links where user_id=recipient and person_id=b.subject_person_id and role='self')
 then raise exception '本人と契約、既存の制作状態を確認してください'; end if;
 select jsonb_build_object('name',display_name,'updated',updated_at,'family',family_id) into strict base
 from public.persons where id=b.subject_person_id and family_id=b.family_id and display_name=contents->>'displayName';
 if jsonb_array_length(contents->'stories') is null or jsonb_array_length(contents->'stories') not between 1 and 200 then raise exception '原稿がありません';end if;
 for item in select a from jsonb_array_elements(contents->'stories') s, lateral jsonb_array_elements(s->'audio') a loop
   if not exists(select from storage.objects where bucket_id='audio' and name=item->>'path' and name like 'interview-work/'||pid::text||'/%' and (metadata->>'size')::bigint>0) then raise exception '肉声が不足しています';end if;
 end loop;
 if ring is not null and (not exists(select from storage.objects where bucket_id='audio' and name=ring->>'path' and name like recipient::text||'/'||(ring->>'id')||'/studio-%.mp4')
 or exists(select from jsonb_array_elements(contents->'stories') x where x->>'question'=ring->>'title')) then raise exception '本人限定の分離を確認してください';end if;
 insert into book_studio.drafts(project,account,subject,baseline,doc,locked,initial_questions)
 values(pid,recipient,b.subject_person_id,base,contents,ring,book_studio.questions(pid));
 insert into book_studio.events values(pid,'00000000-0000-0000-0000-000000000000','service_import',1,now(),null);
 return jsonb_build_object('stage','editing','stories',jsonb_array_length(contents->'stories'));
end $$;
revoke all on function public.studio_import(uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.studio_import(uuid,uuid,uuid,jsonb,jsonb) to service_role;
