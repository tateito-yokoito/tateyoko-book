-- Temporary attachments belong to the guest capability, including before the
-- first text or audio answer exists.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-trial-photos', 'guest-trial-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

alter table public.guest_trial_answers
  add column private_requested boolean not null default false,
  add column photo_only boolean not null default false,
  drop constraint guest_trial_answers_check,
  add constraint guest_trial_answers_content_check check (
    (audio_path is null and audio_mime is null and audio_bytes is null
      and transcription_state = 'complete' and (length(btrim(transcript)) > 0 or photo_only))
    or (audio_path is not null and audio_mime is not null and audio_bytes is not null
      and audio_path like 'guest-trial/' || session_id::text || '/%')
  );

create table public.guest_trial_answer_photos (
  session_id uuid not null references public.guest_trial_sessions(id) on delete cascade,
  question_id text not null check (question_id in (
    'TY_TRIAL_CHILDHOOD01', 'TY_TRIAL_CHILDHOOD02', 'TY_TRIAL_CHILDHOOD03')),
  id uuid not null,
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  primary key (session_id, question_id, id)
);

alter table public.guest_trial_answer_photos enable row level security;
revoke all on public.guest_trial_answer_photos from public, anon, authenticated;
grant select, insert, delete on public.guest_trial_answer_photos to service_role;

create function public.change_guest_trial_answer_photo(
  input_session_id uuid, input_question_id text, input_photo_id uuid,
  input_storage_path text default null
) returns text language plpgsql security invoker
set search_path = pg_catalog, public, storage as $$
declare
  trial public.guest_trial_sessions%rowtype;
  path text;
begin
  if input_question_id is null or input_question_id not in (
    'TY_TRIAL_CHILDHOOD01', 'TY_TRIAL_CHILDHOOD02', 'TY_TRIAL_CHILDHOOD03'
  ) or input_photo_id is null then
    raise exception 'Invalid photo' using errcode = '22023';
  end if;
  select * into trial from public.guest_trial_sessions
    where id = input_session_id for update;
  if trial.id is null or trial.status <> 'active' or trial.expires_at <= now() then
    raise exception 'Trial is no longer active' using errcode = '55000';
  end if;
  if input_storage_path is null then
    -- Removing the only photo would invalidate a previously confirmed
    -- photo-only answer, so return it to the pending state.
    delete from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id and id = input_photo_id
      returning storage_path into path;
    if path is not null and not exists(
      select 1 from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id
    ) then
      delete from public.guest_trial_answers
        where session_id = trial.id and question_id = input_question_id
          and coalesce(btrim(transcript), '') = '' and audio_path is null;
    end if;
    return path;
  end if;
  if input_storage_path !~ ('^' || trial.id::text || '/' || input_question_id ||
       '/' || input_photo_id::text || '\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects where bucket_id = 'guest-trial-photos'
      and name = input_storage_path) then
    raise exception 'Photo is missing' using errcode = '22023';
  end if;
  select storage_path into path from public.guest_trial_answer_photos
    where session_id = trial.id and question_id = input_question_id and id = input_photo_id;
  if path = input_storage_path then return path; end if;
  if (select count(*) from public.guest_trial_answer_photos
      where session_id = trial.id and question_id = input_question_id) >= 3 then
    raise exception 'Too many photos' using errcode = '22023';
  end if;
  insert into public.guest_trial_answer_photos(session_id, question_id, id, storage_path)
    values (trial.id, input_question_id, input_photo_id, input_storage_path);
  return input_storage_path;
end;
$$;
revoke all on function public.change_guest_trial_answer_photo(uuid, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.change_guest_trial_answer_photo(uuid, text, uuid, text)
  to service_role;

create function public.confirm_guest_trial_answer(
  input_session_id uuid, input_question_id text, input_body text, input_private boolean
) returns text language plpgsql security invoker
set search_path = pg_catalog, public as $$
declare
  trial public.guest_trial_sessions%rowtype;
  answer public.guest_trial_answers%rowtype;
  body text := btrim(coalesce(input_body, ''));
begin
  select * into trial from public.guest_trial_sessions
    where id = input_session_id for update;
  if trial.id is null or trial.status <> 'active' or trial.expires_at <= now() then
    raise exception 'Trial is no longer active' using errcode = '55000';
  end if;
  if input_question_id is null or input_question_id not in ('TY_TRIAL_CHILDHOOD01', 'TY_TRIAL_CHILDHOOD02', 'TY_TRIAL_CHILDHOOD03')
    or input_private is null or length(body) > 15000 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  select * into answer from public.guest_trial_answers
    where session_id = trial.id and question_id = input_question_id for update;
  if body = '' and not exists (
    select 1 from public.guest_trial_answer_photos
    where session_id = trial.id and question_id = input_question_id
  ) then raise exception 'An answer or photo is required' using errcode = '22023'; end if;
  if answer.session_id is not null then
    update public.guest_trial_answers set transcript = body, private_requested = input_private,
      transcription_state = 'complete', photo_only = body = '' and audio_path is null
      where session_id = trial.id and question_id = input_question_id;
  else
    insert into public.guest_trial_answers(session_id, question_id, transcript,
      private_requested, transcription_state, photo_only)
    values (trial.id, input_question_id, body, input_private, 'complete', body = '');
  end if;
  return body;
end;
$$;
revoke all on function public.confirm_guest_trial_answer(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.confirm_guest_trial_answer(uuid, text, text, boolean)
  to service_role;
