-- General availability applies to the app entry point. Household and BOOK
-- access continue to use their own membership and production policies.
create or replace function public.family_place_access_allowed()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false;
$$;
revoke all on function public.family_place_access_allowed() from public, anon;
grant execute on function public.family_place_access_allowed() to authenticated;
