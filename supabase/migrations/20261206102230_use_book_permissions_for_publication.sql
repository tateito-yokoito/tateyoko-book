begin;

-- The publication service also checks the confirmed work and production
-- access. This predicate adds no household or family-sharing requirement.
create or replace function public.family_publication_release_actor_allowed(p uuid,u uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select u is not null and exists(
    select from public.book_projects project
    join auth.users actor on actor.id=u and not actor.is_anonymous
    where project.id=p and project.status='active'
      and project.access_status in ('paid','zero_paid','gifted')
      and public.family_managed(p)
      and (public.family_subject(p,u) or public.family_production_supporter(p,u))
  );
$$;

-- Keep the previous migration's private rows as a recovery point. Every
-- still-entitled actor captured there must pass the new live-role check.
do $check$ begin
  if exists(
    select from family_private.legacy_paid_book_publishers kept
    join public.book_projects p on p.id=kept.project_id
    where p.status='active' and p.access_status in ('paid','zero_paid','gifted')
      and public.family_managed(p.id)
      and (public.family_subject(p.id,kept.actor_id)
        or public.family_production_supporter(p.id,kept.actor_id))
      and not public.family_publication_release_actor_allowed(p.id,kept.actor_id)
  ) or has_function_privilege('anon','public.family_publication_release_actor_allowed(uuid,uuid)','execute')
    or has_function_privilege('authenticated','public.family_publication_release_actor_allowed(uuid,uuid)','execute')
  then raise exception 'Publisher role preservation check failed'; end if;
end $check$;

commit;
