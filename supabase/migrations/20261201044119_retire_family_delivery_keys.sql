begin;
create table family_private.retired_media_keys(bucket text not null, path text not null, primary key(bucket,path));
revoke all on family_private.retired_media_keys from public,anon,authenticated;
create function family_private.reject_retired_media_key() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from family_private.retired_media_keys where (bucket,path)=(new.bucket_id,new.name)) then
    raise exception 'This delivery key is retired';
  end if; return new;
end $$;
revoke all on function family_private.reject_retired_media_key() from public,anon,authenticated;
create trigger reject_retired_media_key before insert or update of name,bucket_id on storage.objects
for each row execute function family_private.reject_retired_media_key();
-- These buckets serve the family app only. BOOK keeps its own authorized media routes.
create policy family_checked_delivery_only on storage.objects as restrictive for select to authenticated using (
  bucket_id not in ('family-free-media','family-timeline-photos') or
  not storage.allow_any_operation(array['object.sign','object.sign_many']));
commit;
