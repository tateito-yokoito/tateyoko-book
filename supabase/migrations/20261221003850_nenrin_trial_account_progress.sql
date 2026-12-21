alter table public.guest_trial_sessions
  add column resume_user_id uuid references auth.users(id) on delete cascade,
  add column resume_person_id uuid references public.persons(id) on delete cascade,
  add constraint guest_trial_account_resume_pair check (
    (resume_user_id is null and resume_person_id is null)
    or (resume_user_id is not null and resume_person_id is not null and origin_kind = 'self')
  );

create index guest_trial_account_resume_idx
  on public.guest_trial_sessions (resume_user_id, resume_person_id, created_at desc)
  where resume_user_id is not null;

-- Only return a flag for stories that the caller can already read.
create function public.family_ring_trial_unlinked(input_story_ids uuid[])
returns table(story_id uuid)
language sql stable security definer set search_path = public, pg_temp
as $$
  select s.id from public.family_free_stories s
  where auth.uid() is not null
    and public.family_place_access_allowed()
    and s.id = any(input_story_ids)
    and public.family_free_story_can_read(s.id)
    and (s.question_key in (
      'TY_TRIAL_CHILDHOOD01', 'TY_TRIAL_CHILDHOOD02', 'TY_TRIAL_CHILDHOOD03',
      'BOOK_20261214_OPENING_DAILY_JOY', 'BOOK_20261214_CHILDHOOD_HOME', 'BOOK_20261214_FAMILY_MEMORIES'
    ) or exists (select 1 from public.guest_trial_ring_links g where g.story_id = s.id))
    and not exists (select 1 from public.person_story_book_links b where b.story_id = s.id);
$$;
revoke all on function public.family_ring_trial_unlinked(uuid[]) from public, anon;
grant execute on function public.family_ring_trial_unlinked(uuid[]) to authenticated;
