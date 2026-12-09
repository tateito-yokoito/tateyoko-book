begin;

create or replace function family_private.family_ring_book_delegate(answer_id uuid, project_id uuid)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and family_private.manages_book_answers(project_id,auth.uid())
    and public.experience_data_allowed(project_id,true)
    and public.person_story_linked_answer_readable(answer_id)
    and public.family_ring_answer_readable(answer_id);
$$;
revoke all on function family_private.family_ring_book_delegate(uuid,uuid) from public,anon,authenticated;

create or replace function public.family_ring_book_editor_allowed(input_answer_id uuid)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select public.family_place_access_allowed() and exists (
    select 1 from public.answers a
    join public.book_projects p on p.id=a.book_project_id and p.subject_person_id=a.subject_person_id
    where a.id=input_answer_id and p.access_status in ('paid','gifted','legacy')
      and (public.family_ring_is_self(a.subject_person_id)
        or family_private.family_ring_book_delegate(a.id,p.id))
      and (exists (select 1 from public.user_questions q
        where q.id=a.user_question_id and q.book_project_id=p.id
          and (q.status='answered' or q.answered_at is not null))
        or exists (select 1 from public.book_work_manifests w
          where w.book_project_id=p.id and w.confirmed_at is not null and a.id=any(w.answer_ids)))
  );
$$;
revoke all on function public.family_ring_book_editor_allowed(uuid) from public,anon;
grant execute on function public.family_ring_book_editor_allowed(uuid) to authenticated;

-- Include explicitly delegated projects whose answers are accessed through
-- BOOK role RPCs, rather than the direct answer table policy.
create or replace function public.family_ring_delegated_book_answers(input_person_id uuid)
returns setof jsonb language sql volatile security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id',a.id,'book_project_id',a.book_project_id,'user_question_id',a.user_question_id,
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
    and family_private.manages_book_answers(p.id,auth.uid())
    and public.family_ring_book_editor_allowed(a.id)
    and family_private.family_ring_book_delegate(a.id,p.id);
$$;
revoke all on function public.family_ring_delegated_book_answers(uuid) from public,anon;
grant execute on function public.family_ring_delegated_book_answers(uuid) to authenticated;

create or replace function public.family_ring_update_book_story(
  input_answer_id uuid,input_expected_revision bigint,
  input_body text,input_private boolean
) returns jsonb language plpgsql security definer
set search_path=public,auth as $$
declare a public.answers%rowtype; e public.family_ring_story_editions%rowtype;
  frozen boolean; next_visibility text; next_revision bigint;
  subject_actor boolean;
begin
  if not public.family_place_access_allowed()
    or input_body is null or octet_length(input_body)>400000
    or nullif(btrim(input_body),'') is null or input_private is null then
    raise exception 'Invalid year-ring edit' using errcode='42501';
  end if;
  select * into a from public.answers where id=input_answer_id for update;
  if a.id is null or a.subject_person_id is null
    or not public.family_ring_book_editor_allowed(a.id)
    or not exists(select 1 from public.book_projects p where p.id=a.book_project_id
      and p.subject_person_id=a.subject_person_id
      and p.access_status in ('paid','gifted','legacy'))
    or not (exists(select 1 from public.user_questions q where q.id=a.user_question_id
      and q.book_project_id=a.book_project_id
      and (q.status='answered' or q.answered_at is not null))
      or exists(select 1 from public.book_work_manifests w
        where w.book_project_id=a.book_project_id and w.confirmed_at is not null
          and a.id=any(w.answer_ids))) then
    raise exception 'Story unavailable' using errcode='42501';
  end if;
  subject_actor:=public.family_ring_is_self(a.subject_person_id);
  next_visibility:=case when input_private then 'private' else 'family' end;
  select * into e from public.family_ring_story_editions where answer_id=a.id for update;
  select exists(select 1 from public.book_work_manifests w
    where w.book_project_id=a.book_project_id and w.confirmed_at is not null
      and a.id=any(w.answer_ids)) into frozen;
  if not subject_actor then
    -- A delegated text edit keeps the effective existing visibility.
    next_visibility:=case when frozen and e.answer_id is not null then e.visibility
      when a.access_override='private_forever' or a.answer_personal_only then 'private'
      else 'family' end;
  end if;
  if frozen then
    if input_expected_revision is distinct from coalesce(e.revision,a.text_revision) then
      raise exception 'Story changed' using errcode='40001';
    end if;
    next_revision:=coalesce(e.revision,a.text_revision)+1;
    insert into public.family_ring_story_editions
      (answer_id,book_project_id,person_id,body,visibility,revision)
    values(a.id,a.book_project_id,a.subject_person_id,btrim(input_body),next_visibility,next_revision)
    on conflict(answer_id) do update set body=excluded.body,
      visibility=excluded.visibility,revision=excluded.revision,updated_at=now();
  else
    if input_expected_revision is distinct from a.text_revision then
      raise exception 'Story changed' using errcode='40001';
    end if;
    update public.answers set transcript_edited=btrim(input_body),
      access_override=case when subject_actor then
        case when input_private then 'private_forever' else 'inherit' end
        else a.access_override end,
      text_revision=a.text_revision+1 where id=a.id;
    next_revision:=a.text_revision+1;
  end if;
  return jsonb_build_object('body',btrim(input_body),'private',next_visibility='private',
    'text_revision',next_revision);
end;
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
      and (family_private.family_ring_book_delegate(a.id,a.book_project_id) or (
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
    and (family_private.family_ring_book_delegate(a.id,a.book_project_id) or (
      (family.owner_user_id=auth.uid()
      or public.family_ring_is_self(e.person_id)
      or public.person_story_co_manager_allowed(e.person_id))
    and (e.visibility='family' or public.family_ring_is_self(e.person_id))));
$$;

create or replace function public.family_ring_media_upload_allowed(input_path text)
returns boolean language plpgsql stable security definer
set search_path=public,auth as $$
declare
  answer_text text := split_part(input_path,'/',2);
begin
  if auth.uid() is null
    or split_part(input_path,'/',1) is distinct from auth.uid()::text
    or answer_text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or split_part(input_path,'/',3) = ''
    or split_part(input_path,'/',4) <> '' then
    return false;
  end if;
  return exists (
    select 1 from public.answers a
    join public.book_work_manifests w on w.book_project_id=a.book_project_id
    where a.id=answer_text::uuid
      and public.family_ring_book_editor_allowed(a.id)
      and w.confirmed_at is not null
      and a.id=any(w.answer_ids)
  );
end;
$$;

create or replace function public.family_ring_confirmed_media_allowed(input_answer uuid, input_person uuid, input_path text)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select split_part(input_path,'/',2)=input_answer::text
    and public.family_ring_media_upload_allowed(input_path)
    and exists(select 1 from public.answers a where a.id=input_answer and a.subject_person_id=input_person)
    and exists(select 1 from storage.objects o where o.bucket_id='family-ring-media' and o.name=input_path);
$$;
revoke all on function public.family_ring_confirmed_media_allowed(uuid,uuid,text) from public,anon;
grant execute on function public.family_ring_confirmed_media_allowed(uuid,uuid,text) to authenticated;

alter policy family_ring_story_media_insert on public.family_ring_story_media
  with check (uploaded_by=auth.uid()
    and public.family_ring_confirmed_media_allowed(answer_id,person_id,storage_path));

-- The Edge Function uploads the blob first. Commit the added audio and revised
-- text together at the same revision, after rechecking the actor and destination.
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
    or not family_private.family_ring_book_delegate(a.id,p.id)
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
revoke all on function public.family_ring_commit_delegated_audio(uuid,bigint,text,text,boolean,text,integer) from public,anon;
grant execute on function public.family_ring_commit_delegated_audio(uuid,bigint,text,text,boolean,text,integer) to authenticated;

commit;
