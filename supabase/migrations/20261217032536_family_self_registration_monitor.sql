begin;

create table family_private.self_registration_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_opened_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table family_private.self_registration_progress enable row level security;
revoke all on family_private.self_registration_progress from public, anon, authenticated;

create function public.record_family_self_registration_opened(input_family uuid)
returns void language sql security definer set search_path = '' as $$
  insert into family_private.self_registration_progress (user_id)
  select f.owner_user_id
  from public.families f
  where f.id = input_family and f.owner_user_id = auth.uid()
    and not exists (
      select from public.user_person_links l where l.user_id = f.owner_user_id and l.role = 'self'
    )
  on conflict (user_id) do update set last_opened_at = now()
  where self_registration_progress.completed_at is null;
$$;

create function family_private.complete_self_registration_progress()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update family_private.self_registration_progress
  set completed_at = now()
  where user_id = new.user_id and completed_at is null;
  return new;
end;
$$;

create trigger family_self_registration_completed
after insert on public.user_person_links
for each row when (new.role = 'self')
execute function family_private.complete_self_registration_progress();

create function public.family_self_registration_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select from public.admin_users a where a.user_id = auth.uid() and a.is_active and a.role = 'owner'
  ) then
    raise insufficient_privilege;
  end if;
  -- If the form measurement reached the database just after registration,
  -- the persisted self link still identifies the account as completed.
  return (
    select jsonb_build_object(
      'opened', count(*),
      'completed', count(*) filter (where completed),
      'pending', count(*) filter (where not completed),
      'pending_over_24h', count(*) filter (where not completed and last_opened_at <= now() - interval '24 hours')
    )
    from (
      select p.last_opened_at, p.completed_at is not null or exists (
        select from public.user_person_links l where l.user_id = p.user_id and l.role = 'self'
      ) as completed
      from family_private.self_registration_progress p
    ) progress
  );
end;
$$;

revoke all on function family_private.complete_self_registration_progress(),
  public.record_family_self_registration_opened(uuid), public.family_self_registration_summary()
  from public, anon, authenticated;
grant execute on function public.record_family_self_registration_opened(uuid), public.family_self_registration_summary()
  to authenticated;

commit;
