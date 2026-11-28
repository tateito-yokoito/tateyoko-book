-- A family purchase for a different person does not start the purchaser's own BOOK.
create or replace function public.guest_trial_book_started()
returns boolean language plpgsql security definer
set search_path=public,auth,pg_temp as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not public.family_place_access_allowed() then
    raise exception 'Family app access required' using errcode='42501';
  end if;

  return exists (
    select 1 from public.book_projects p
    where p.owner_user_id = actor
      and (
        p.access_status in ('paid','gifted','legacy')
        or (p.access_status = 'refunded' and p.onboarding_status in ('in_progress','completed'))
      )
      and not (
        p.subject_person_id is not null
        and p.onboarding_preferences->>'family_place_person_id' is not distinct from p.subject_person_id::text
        and not exists (
          select 1 from public.user_person_links l
          where l.person_id = p.subject_person_id and l.user_id = actor and l.role = 'self'
        )
      )
  );
end;
$$;
