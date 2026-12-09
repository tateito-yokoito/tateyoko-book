begin;

-- Carry forward only the existing publisher roles on active, paid family
-- books. This applies to publication, not to other rollout-gated operations.
create table family_private.legacy_paid_book_publishers (
  project_id uuid not null references public.book_projects(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  primary key (project_id,actor_id)
);
alter table family_private.legacy_paid_book_publishers enable row level security;
revoke all on family_private.legacy_paid_book_publishers from public,anon,authenticated;

insert into family_private.legacy_paid_book_publishers(project_id,actor_id)
select p.id, candidate.actor_id
from public.book_projects p
cross join lateral (
  select p.owner_user_id as actor_id
  union select b.subject_user_id from public.family_subject_bindings b
    where b.person_id=p.subject_person_id
  union select s.supporter_user_id from public.project_supporters s
    where s.book_project_id=p.id and s.status='active'
) candidate
join auth.users actor on actor.id=candidate.actor_id and not actor.is_anonymous
where p.status='active' and p.access_status in ('paid','zero_paid','gifted')
  and public.family_managed(p.id)
  and not public.family_release_actor_allowed(p.id,candidate.actor_id)
  and (public.family_subject(p.id,candidate.actor_id)
    or public.family_production_supporter(p.id,candidate.actor_id));

create function public.family_publication_release_actor_allowed(p uuid,u uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.family_release_actor_allowed(p,u) or exists(
    select from family_private.legacy_paid_book_publishers kept
    join public.book_projects project on project.id=kept.project_id
    join family_private.rollout rollout on rollout.id and rollout.enabled
    where kept.project_id=p and kept.actor_id=u and project.status='active'
      and project.access_status in ('paid','zero_paid','gifted')
      and public.family_managed(p)
      and (public.family_subject(p,u) or public.family_production_supporter(p,u))
  );
$$;
revoke all on function public.family_publication_release_actor_allowed(uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_publication_release_actor_allowed(uuid,uuid) to service_role;

commit;
