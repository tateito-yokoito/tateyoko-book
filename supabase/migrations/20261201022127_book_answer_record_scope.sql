begin;
-- Explicit family sharing is an audience ceiling for new editions. Existing
-- edition snapshots and ownership records are never rewritten by this migration.
create or replace function public.book_answer_can_be_included(input_answer_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.answers a
    where a.id=input_answer_id and a.access_override is distinct from 'private_forever'
      and not coalesce(a.answer_personal_only,false)
      and not exists (select 1 from public.family_ring_story_editions e
        where e.answer_id=a.id and e.visibility='private')
      and not exists (select 1 from public.person_story_book_links l
        join public.family_free_stories s on s.id=l.story_id
        left join family_private.record_audiences scope on scope.story_id=s.id
        where l.answer_id=a.id and (s.visibility='private' or scope.scope in ('private','group')))
  );
$$;
commit;
