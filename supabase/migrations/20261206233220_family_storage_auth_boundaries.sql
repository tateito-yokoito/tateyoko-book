create or replace function family_private.limit_burst_media_uploads()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  -- Supabase's completed Storage write runs as the provider role. Use
  -- the owner recorded by Storage when the request JWT is not available.
  if actor is null and new.owner_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    actor:=new.owner_id::uuid;
  end if;
  if actor is null or new.metadata->>'size' is null or new.bucket_id not in
    ('family-person-portraits','family-record-media','family-timeline-photos','family-free-media','family-ring-media','audio','photos','videos')
    then return new; end if;
  if tg_op='UPDATE' and old.version is not distinct from new.version then return new; end if;
  if new.bucket_id='family-person-portraits' then
    if family_private.take_family_usage_slot(actor,'profile_upload',30) then return new; end if;
  elsif family_private.take_family_usage_slot(actor,'media_upload',300) then return new;
  end if;
  raise exception '短時間に多くのファイルを登録したため、時間を置いてからお試しください。' using errcode='PT429';
end;
$$;
