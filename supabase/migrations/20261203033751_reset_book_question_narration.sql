begin;

-- Keep the answer identity and committed photos. Use the same private
-- recording archive as the existing single-answer recording replacement.
create or replace function public.reset_book_question_narration(
  input_project_id uuid, input_question_id uuid, input_answer_id uuid,
  input_text_revision bigint, input_audio_ids uuid[], input_expected_text jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  answer public.answers%rowtype;
  committed_audio_ids uuid[];
  audio_owner uuid;
  previous_body text;
begin
  if actor is null or not exists (
    select 1 from public.book_projects p
    join public.user_questions q on q.book_project_id = p.id
    where p.id = input_project_id and p.owner_user_id = actor and p.status = 'active'
      and q.id = input_question_id and q.user_id = actor and q.is_active
      and public.experience_data_allowed(p.id,true)
      and (not public.unpaid_trial_project(p.id) or public.unpaid_trial_question(p.id,q.id))
  ) then
    raise exception 'Answer unavailable' using errcode = '42501';
  end if;

  -- Serialize with edition confirmation and with attaching a Ring record
  -- to this question. Acquire locks before inspecting the linked records.
  perform 1 from public.book_projects
  where id = input_project_id and owner_user_id = actor and status = 'active'
  for share;
  if not found then
    raise exception 'Answer unavailable' using errcode = '42501';
  end if;
  perform 1 from public.user_questions
  where id = input_question_id and book_project_id = input_project_id and user_id = actor and is_active
  for update;
  if not found then
    raise exception 'Answer unavailable' using errcode = '42501';
  end if;

  select * into answer from public.answers
  where id = input_answer_id and book_project_id = input_project_id
    and user_question_id = input_question_id and user_id = actor
  for update;
  if not found then
    raise exception 'Answer unavailable' using errcode = '42501';
  end if;

  select coalesce(array_agg(id order by id), '{}'::uuid[]) into committed_audio_ids
    from public.media_assets where answer_id = answer.id and asset_type = 'audio';
  if answer.text_revision is distinct from input_text_revision
    or jsonb_build_object('style',answer.selected_style,'body',answer.transcript_edited) is distinct from input_expected_text
    or committed_audio_ids is distinct from (select array(select id from unnest(input_audio_ids) id order by id))
  then
    raise exception 'Answer changed. Reload before resetting.' using errcode = 'PT409';
  end if;

  -- Some existing deployments allow changes to working source rows after
  -- the edition is frozen. The reset operation still protects those sources.
  if exists (
    select 1 from public.book_work_manifests w
    where w.book_project_id = input_project_id and w.confirmed_at is not null
      and answer.id = any(w.answer_ids)
  ) then
    raise exception 'This answer is included in a confirmed book.' using errcode = '55000';
  end if;

  if exists (select 1 from public.person_story_book_links where answer_id = answer.id)
    or exists (select 1 from public.family_ring_story_editions where answer_id = answer.id)
    or exists (select 1 from public.family_ring_story_media where answer_id = answer.id)
    or exists (select 1 from public.video_stories where source_answer_id = answer.id)
    or exists (select 1 from public.voice_publication_items where source_answer_id = answer.id)
    or exists (select 1 from public.project_introduction_sources where answer_id = answer.id)
  then
    raise exception 'This answer is used by another record.' using errcode = '55000';
  end if;

  previous_body := coalesce(nullif(answer.transcript_edited,''),nullif(answer.transcript_readable,''),
    nullif(answer.transcript_clean,''),nullif(answer.transcript_raw,''),answer.snippet,'');
  if previous_body <> '' then
    insert into public.answer_text_versions(answer_id,user_id,text_revision,body,reason)
    values(answer.id,actor,answer.text_revision,previous_body,'edit') on conflict do nothing;
  end if;

  update public.answers set
    transcript_raw=null, transcript_edited=null, transcript_clean=null,
    transcript_readable=null, transcript_essay=null, snippet=null, ai_mirror=null,
    text_revision=text_revision+1,
    meta_json=coalesce(meta_json,'{}'::jsonb)||jsonb_build_object('narration_reset',true)
  where id=answer.id;

  for audio_owner in select distinct user_id from public.media_assets
    where answer_id=answer.id and asset_type='audio'
  loop
    perform public.archive_current_answer_audio(answer.id,audio_owner);
  end loop;
end;
$$;
revoke all on function public.reset_book_question_narration(uuid,uuid,uuid,bigint,uuid[],jsonb) from public,anon;
grant execute on function public.reset_book_question_narration(uuid,uuid,uuid,bigint,uuid[],jsonb) to authenticated;
commit;
