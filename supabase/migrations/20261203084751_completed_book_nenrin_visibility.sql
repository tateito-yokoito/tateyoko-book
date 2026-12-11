begin;

create function family_private.family_ring_completed_book_available(answer_id uuid, project_id uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select public.experience_data_allowed(project_id,false)
    and exists (select 1 from public.book_work_manifests w
      where w.book_project_id=project_id and w.confirmed_at is not null and answer_id=any(w.answer_ids))
    and not exists (
      select 1 from (
        select c.order_id,c.refund_confirmed_at from public.experience_contracts c
        where c.book_project_id=project_id and c.payment_confirmed_at is not null
        order by (c.refund_confirmed_at is null) desc,c.created_at desc limit 1
      ) current_contract
      where current_contract.refund_confirmed_at is not null
        or exists(select 1 from public.experience_refund_requests r where r.order_id=current_contract.order_id)
    );
$$;

create or replace function family_private.family_ring_book_delegate(answer_id uuid, project_id uuid)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and family_private.manages_book_answers(project_id,auth.uid())
    and (public.experience_data_allowed(project_id,true)
      or family_private.family_ring_completed_book_available(answer_id,project_id))
    and public.person_story_linked_answer_readable(answer_id)
    and public.family_ring_answer_readable(answer_id);
$$;

create function family_private.family_ring_book_editor_delegate(answer_id uuid, project_id uuid)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select family_private.family_ring_book_delegate(answer_id,project_id) or (
    public.book_role_is_helper(project_id)
    and family_private.family_ring_completed_book_available(answer_id,project_id)
    and public.person_story_linked_answer_readable(answer_id)
    and public.family_ring_answer_readable(answer_id)
    and exists(select 1 from public.answers a
      left join public.family_ring_story_editions e on e.answer_id=a.id
      where a.id=$1 and a.book_project_id=$2
        and coalesce(a.access_override,'inherit')<>'private_forever' and not a.answer_personal_only
        and coalesce(e.visibility,'family')='family')
  );
$$;
revoke all on function family_private.family_ring_completed_book_available(uuid,uuid),
  family_private.family_ring_book_editor_delegate(uuid,uuid) from public,anon,authenticated;

-- Change the Nenrin edition under the same answer lock and revision as a
-- text edit. Never write a client-supplied body or change the BOOK answer.
create function public.family_ring_set_completed_visibility(
  input_answer_id uuid, input_expected_revision bigint, input_private boolean
)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
  answer public.answers%rowtype;
  edition public.family_ring_story_editions%rowtype;
  body_text text;
  next_revision bigint;
begin
  select * into answer from public.answers where id=input_answer_id for update;
  if answer.id is null or input_private is null
    or not public.family_ring_book_editor_allowed(answer.id)
    or not (public.family_ring_is_self(answer.subject_person_id)
      or family_private.family_ring_book_delegate(answer.id,answer.book_project_id))
    or not exists(select 1 from public.book_work_manifests w
      where w.book_project_id=answer.book_project_id and w.confirmed_at is not null and answer.id=any(w.answer_ids))
  then
    raise exception 'Story unavailable' using errcode='42501';
  end if;

  select * into edition from public.family_ring_story_editions where answer_id=answer.id for update;
  if input_expected_revision is distinct from coalesce(edition.revision,answer.text_revision) then
    raise exception 'Story changed' using errcode='40001';
  end if;

  body_text:=coalesce(edition.body,nullif(answer.transcript_edited,''),
    nullif(answer.transcript_readable,''),nullif(answer.transcript_clean,''),'');
  next_revision:=coalesce(edition.revision,answer.text_revision)+1;
  insert into public.family_ring_story_editions
    (answer_id,book_project_id,person_id,body,visibility,revision)
  values(answer.id,answer.book_project_id,answer.subject_person_id,body_text,
    case when input_private then 'private' else 'family' end,next_revision)
  on conflict(answer_id) do update set
    visibility=excluded.visibility,revision=excluded.revision,updated_at=now();
  return jsonb_build_object('body',body_text,'private',input_private,'text_revision',next_revision);
end;
$$;
revoke all on function public.family_ring_set_completed_visibility(uuid,bigint,boolean) from public,anon;
grant execute on function public.family_ring_set_completed_visibility(uuid,bigint,boolean) to authenticated;

create or replace function public.family_ring_book_editor_allowed(input_answer_id uuid)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select public.family_place_access_allowed() and exists (
    select 1 from public.answers a
    join public.book_projects p on p.id=a.book_project_id and p.subject_person_id=a.subject_person_id
    where a.id=input_answer_id and p.access_status in ('paid','gifted','legacy')
      and (public.family_ring_is_self(a.subject_person_id)
        or family_private.family_ring_book_editor_delegate(a.id,p.id))
      and (exists (select 1 from public.user_questions q
        where q.id=a.user_question_id and q.book_project_id=p.id
          and (q.status='answered' or q.answered_at is not null))
        or exists (select 1 from public.book_work_manifests w
          where w.book_project_id=p.id and w.confirmed_at is not null and a.id=any(w.answer_ids)))
  );
$$;

create or replace function public.family_ring_delegated_book_answers(input_person_id uuid)
returns setof jsonb language sql volatile security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id',a.id,'ring_can_lock',family_private.manages_book_answers(p.id,auth.uid()),'book_project_id',a.book_project_id,'user_question_id',a.user_question_id,
    'question_id',a.question_id,'sequence_order',a.sequence_order,'selected_style',a.selected_style,
    'transcript_edited',a.transcript_edited,'transcript_readable',a.transcript_readable,
    'transcript_clean',a.transcript_clean,'text_revision',a.text_revision,
    'access_override',case when a.answer_personal_only then 'private_forever' else a.access_override end,
    'ring_question',case when q.id is not null then jsonb_build_object(
      'id',q.id,'question_id',q.question_id,'question_text_snapshot',q.question_text_snapshot,
      'custom_question_text',q.custom_question_text,'chapter',q.chapter,'status',q.status,
      'answered_at',q.answered_at,'meta_json',jsonb_build_object('include_in_book_body',q.meta_json->'include_in_book_body')) end,
    'ring_has_media',media.total>0,'ring_has_audio',media.audio>0,'ring_photo_count',media.photos,
    'ring_frozen',exists (select 1 from public.book_work_manifests w where w.book_project_id=p.id
      and w.confirmed_at is not null and a.id=any(w.answer_ids)))
  from public.book_projects p
  join public.answers a on a.book_project_id=p.id and a.subject_person_id=p.subject_person_id
  left join public.user_questions q on q.id=a.user_question_id and q.book_project_id=p.id
  cross join lateral (
    select count(*) as total, count(*) filter(where m.asset_type='audio') as audio,
      count(*) filter(where m.asset_type='photo') as photos
    from (
      select asset_type from public.media_assets where answer_id=a.id
      union all select asset_type from public.family_ring_story_media where answer_id=a.id
      union all select 'video' from public.video_stories where source_answer_id=a.id and status='ready'
    ) m
  ) media
  where p.subject_person_id=input_person_id and p.status='active' and p.access_status in ('paid','gifted','legacy')
    and public.family_ring_book_editor_allowed(a.id)
    and family_private.family_ring_book_editor_delegate(a.id,p.id);
$$;

create or replace function public.family_ring_can_read_answer(input_answer_id uuid)
returns boolean language sql volatile security definer
set search_path=public,auth as $$
  select public.family_place_access_allowed() and exists (
    select 1 from public.answers a
    join public.book_projects p on p.id=a.book_project_id
    join public.persons subject on subject.id=a.subject_person_id
    join public.families family on family.id=subject.family_id
    left join public.family_ring_story_editions e on e.answer_id=a.id
    where a.id=input_answer_id and a.subject_person_id=p.subject_person_id
      and public.experience_data_allowed(a.book_project_id,false)
      and (family_private.family_ring_book_editor_delegate(a.id,a.book_project_id) or (
        (public.family_ring_is_self(a.subject_person_id)
        or coalesce(e.visibility,case when a.access_override='private_forever'
          then 'private' else 'family' end)='family')
      and (family.owner_user_id=auth.uid()
        or public.family_ring_is_self(a.subject_person_id)
        or public.person_story_co_manager_allowed(a.subject_person_id)))));
$$;

create or replace function public.family_ring_edited_stories(input_person_id uuid)
returns table(answer_id uuid,book_project_id uuid,question_id uuid,
  question_text text,chapter text,body text,visibility text,revision bigint)
language sql stable security definer set search_path=public,auth as $$
  select e.answer_id,e.book_project_id,q.id,
    coalesce(q.question_text_snapshot,q.custom_question_text,base_q.content,'人生の語り'),
    coalesce(q.chapter,base_q.chapter,'その他の語り'),e.body,e.visibility,e.revision
  from public.family_ring_story_editions e
  join public.answers a on a.id=e.answer_id
  left join public.user_questions q on q.id=a.user_question_id
  left join public.questions base_q on base_q.id=a.question_id
  join public.book_projects p on p.id=e.book_project_id
  join public.persons subject on subject.id=e.person_id
  join public.families family on family.id=subject.family_id
  where e.person_id=input_person_id and a.subject_person_id=input_person_id
    and ((q.book_project_id=e.book_project_id
      and (q.status='answered' or q.answered_at is not null))
      or exists(select 1 from public.book_work_manifests w
        where w.book_project_id=e.book_project_id and w.confirmed_at is not null
          and a.id=any(w.answer_ids)))
    and public.family_place_access_allowed()
    and public.experience_data_allowed(e.book_project_id,false)
    and (family_private.family_ring_book_editor_delegate(a.id,a.book_project_id) or (
      (family.owner_user_id=auth.uid()
      or public.family_ring_is_self(e.person_id)
      or public.person_story_co_manager_allowed(e.person_id))
    and (e.visibility='family' or public.family_ring_is_self(e.person_id))));
$$;


create or replace function public.family_ring_commit_delegated_audio(
  input_answer uuid, input_revision bigint, input_body text, input_path text,
  input_frozen boolean, input_raw text, input_duration integer
)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
  a public.answers%rowtype;
  p public.book_projects%rowtype;
  frozen boolean;
  result jsonb;
begin
  select project.* into p from public.book_projects project
    join public.answers answer on answer.book_project_id=project.id
    where answer.id=input_answer for share of project;
  select * into a from public.answers where id=input_answer and book_project_id=p.id for update;
  if a.id is null or not public.family_ring_book_editor_allowed(a.id)
    or not family_private.family_ring_book_editor_delegate(a.id,p.id)
    or input_duration is null or input_duration not between 1 and 600
    or input_raw is null or octet_length(input_raw)>400000
    or split_part(input_path,'/',1) is distinct from auth.uid()::text then
    raise exception 'Story unavailable' using errcode='42501';
  end if;
  select exists(select 1 from public.book_work_manifests w
    where w.book_project_id=p.id and w.confirmed_at is not null and a.id=any(w.answer_ids)) into frozen;
  if frozen is distinct from input_frozen then
    raise exception 'Story changed' using errcode='40001';
  end if;
  if frozen then
    if not public.family_ring_confirmed_media_allowed(a.id,a.subject_person_id,input_path) then
      raise exception 'Audio unavailable' using errcode='42501';
    end if;
    insert into public.family_ring_story_media(answer_id,person_id,storage_path,uploaded_by,asset_type)
      values(a.id,a.subject_person_id,input_path,auth.uid(),'audio');
  else
    if input_path !~ ('^'||auth.uid()::text||'/'||p.id::text||'/'||a.id::text||'/part-[0-9a-f-]{36}[.](m4a|webm|aac|mp3|ogg|wav)$')
      or not exists(select 1 from storage.objects where bucket_id='audio' and name=input_path) then
      raise exception 'Audio unavailable' using errcode='42501';
    end if;
    insert into public.media_assets(answer_id,user_id,book_project_id,person_id,family_id,asset_type,storage_path,is_primary,meta_json)
      values(a.id,a.user_id,p.id,a.subject_person_id,p.family_id,'audio',input_path,false,
        jsonb_build_object('source','year_ring_addendum','actor_user_id',auth.uid(),'duration_seconds',input_duration,'transcript_raw',input_raw));
  end if;
  result:=public.family_ring_update_book_story(a.id,input_revision,input_body,
    coalesce(a.access_override='private_forever',false) or a.answer_personal_only);
  return result;
end;
$$;


create function public.family_ring_delegated_answer_media(input_answer_id uuid)
returns table(id uuid,asset_type text,storage_path text) language sql volatile security definer
set search_path = ''
as $$
  select m.id,m.asset_type,m.storage_path from public.media_assets m
  join public.answers a on a.id=m.answer_id
  where a.id=input_answer_id and m.asset_type in ('audio','photo')
    and public.family_ring_book_editor_allowed(a.id)
    and family_private.family_ring_book_editor_delegate(a.id,a.book_project_id)
  order by m.created_at,m.id;
$$;
revoke all on function public.family_ring_delegated_answer_media(uuid) from public,anon;
grant execute on function public.family_ring_delegated_answer_media(uuid) to authenticated;

create function public.family_ring_delegated_media_readable(bucket text, object_path text)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select auth.uid() is not null and bucket in ('audio','photos') and exists(
    select 1 from public.media_assets m join public.answers a on a.id=m.answer_id
    where m.storage_path=object_path and m.asset_type=case bucket when 'audio' then 'audio' else 'photo' end
      and public.family_ring_book_editor_allowed(a.id)
      and family_private.family_ring_book_editor_delegate(a.id,a.book_project_id));
$$;
revoke all on function public.family_ring_delegated_media_readable(text,text) from public,anon;
grant execute on function public.family_ring_delegated_media_readable(text,text) to authenticated;
create policy family_ring_delegated_media_read on storage.objects
  for select to authenticated using(public.family_ring_delegated_media_readable(bucket_id,name));

commit;
