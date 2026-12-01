begin;
-- A timeline attachment keeps its record ID when an old delivery key is retired.
alter table public.family_timeline_photos alter column storage_path drop expression;
alter table public.family_timeline_photos alter column storage_path set not null;
create function family_private.assign_timeline_storage_path() returns trigger
language plpgsql set search_path='' as $$
begin
  new.storage_path := new.created_by::text || '/' || new.id::text;
  return new;
end;
$$;
revoke all on function family_private.assign_timeline_storage_path() from public,anon,authenticated;
create trigger assign_timeline_storage_path before insert on public.family_timeline_photos
for each row execute function family_private.assign_timeline_storage_path();
commit;
