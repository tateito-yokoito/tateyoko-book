begin;

-- Retire only the guest copies. The normal guest cleanup retries Storage
-- failures independently of the user's deletion transaction.
create table public.guest_trial_retired_media (
  bucket text not null check (bucket in ('guest-trial-audio','guest-trial-photos')),
  path text not null,
  retired_at timestamptz not null default now(),
  primary key (bucket,path)
);
alter table public.guest_trial_retired_media enable row level security;
revoke all on public.guest_trial_retired_media from public,anon,authenticated;
grant select,delete on public.guest_trial_retired_media to service_role;

create function public.delete_unlinked_free_trial_story(input_story uuid, input_revision bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  story public.family_free_stories%rowtype;
  linked public.guest_trial_ring_links%rowtype;
  trial public.guest_trial_sessions%rowtype;
begin
  if actor is null or not public.family_place_access_allowed() then
    raise exception 'Family app access required' using errcode='42501';
  end if;
  select s.* into story from public.family_free_stories s
  where s.id=input_story and exists (
    select 1 from public.user_person_links l
    where l.person_id=s.person_id and l.user_id=actor and l.role='self'
  );
  if not found then
    raise exception 'Free trial story unavailable' using errcode='42501';
  end if;

  -- The existing save and BOOK handoff acquire the session lock first.
  select * into linked from public.guest_trial_ring_links where story_id=input_story;
  if linked.session_id is not null then
    select * into trial from public.guest_trial_sessions where id=linked.session_id for update;
  end if;
  select * into story from public.family_free_stories where id=input_story for update;
  if not found or story.revision is distinct from input_revision then
    raise exception 'Free trial story changed' using errcode='PT409';
  end if;
  if not exists (select from public.family_ring_trial_unlinked(array[input_story]))
    or exists (select from public.person_story_book_links where story_id=input_story)
    or trial.status in ('claimed','checkout_pending','paid_unclaimed')
    or (linked.session_id is not null and not exists (
      select 1 from public.guest_trial_ring_links l
      join public.guest_trial_ring_claims c on c.session_id=l.session_id
      where l.story_id=input_story and l.session_id=linked.session_id
        and l.question_id=linked.question_id and c.user_id=actor and c.person_id=story.person_id
    ))
    or (linked.session_id is null and exists (
      select 1 from public.guest_trial_ring_links where story_id=input_story
    )) then
    raise exception 'Free trial story unavailable' using errcode='PT409';
  end if;

  if linked.session_id is not null then
    insert into public.guest_trial_retired_media(bucket,path)
      select 'guest-trial-audio',audio_path from public.guest_trial_answers
        where session_id=linked.session_id and question_id=linked.question_id and audio_path is not null
      union all
      select 'guest-trial-photos',storage_path from public.guest_trial_answer_photos
        where session_id=linked.session_id and question_id=linked.question_id
      on conflict do nothing;
    delete from public.guest_trial_answer_photos
      where session_id=linked.session_id and question_id=linked.question_id;
    delete from public.guest_trial_answers
      where session_id=linked.session_id and question_id=linked.question_id;
    update public.guest_trial_sessions set status='active',last_used_at=now()
      where id=linked.session_id and status='completed' and expires_at>now();
    delete from public.guest_trial_ring_links where story_id=input_story;
  end if;

  -- Attachment metadata belongs to the story. Record assets and their files
  -- have independent ownership and are deliberately absent from this cleanup.
  delete from public.family_free_stories where id=input_story;
end;
$$;
revoke all on function public.delete_unlinked_free_trial_story(uuid,bigint) from public,anon,authenticated;
grant execute on function public.delete_unlinked_free_trial_story(uuid,bigint) to authenticated;
notify pgrst, 'reload schema';

commit;
