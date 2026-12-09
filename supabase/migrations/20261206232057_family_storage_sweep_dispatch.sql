begin;

-- A staged path has one uploaded version. A retry inspects that same file.
-- A resumable session for a new path has no storage.objects row to sweep.
create function family_private.protect_staged_family_upload_version()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.bucket_id in ('family-timeline-photos','family-person-portraits','family-free-media')
    and new.metadata->>'size' is not null and old.version is distinct from new.version
    and exists(select from family_private.family_storage_sweep_queue q
      where q.bucket=old.bucket_id and q.path=old.name) then
    raise exception 'アップロード済みのファイルは上書きできません。' using errcode='PT409';
  end if;
  return new;
end;
$$;
create trigger family_storage_protect_staged_version before update on storage.objects
for each row execute function family_private.protect_staged_family_upload_version();

create table family_private.family_storage_actor_windows (
  actor uuid not null,
  purpose text not null,
  window_start timestamptz not null,
  requests integer not null,
  primary key (actor,purpose)
);
alter table family_private.family_storage_actor_windows enable row level security;
revoke all on family_private.family_storage_actor_windows from public,anon,authenticated;

create function family_private.take_family_usage_slot(input_actor uuid,input_purpose text,input_limit integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare this_hour timestamptz := date_trunc('hour',statement_timestamp());
begin
  insert into family_private.family_storage_actor_windows(actor,purpose,window_start,requests)
    values(input_actor,input_purpose,this_hour,1)
  on conflict(actor,purpose) do update set
    window_start=excluded.window_start,
    requests=case when family_storage_actor_windows.window_start < excluded.window_start
      then 1 else family_storage_actor_windows.requests+1 end
  where family_storage_actor_windows.window_start < excluded.window_start
    or family_storage_actor_windows.requests<input_limit;
  return found;
end;
$$;

create function family_private.limit_burst_media_uploads()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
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
create trigger family_storage_limit_burst after insert or update on storage.objects
for each row execute function family_private.limit_burst_media_uploads();

-- Called only by Edge Functions after checking the end user's session and
-- confirming that the user may edit this story.
create function public.reserve_family_story_ai(input_actor uuid)
returns boolean language sql volatile security definer set search_path='' as $$
  select family_private.take_family_usage_slot(input_actor,'story_ai',30);
$$;
revoke all on function public.reserve_family_story_ai(uuid) from public,anon,authenticated;
grant execute on function public.reserve_family_story_ai(uuid) to service_role;

-- This is intentionally not scheduled by the migration. Register the daily
-- job separately, in each environment after approval.
create function family_private.dispatch_family_storage_sweep(input_preview boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare project_url text; service_key text;
begin
  select decrypted_secret into project_url from vault.decrypted_secrets where name='book_production_project_url' limit 1;
  select decrypted_secret into service_key from vault.decrypted_secrets where name='book_production_service_key' limit 1;
  if project_url is null or service_key is null then return null; end if;
  return net.http_post(url:=rtrim(project_url,'/')||'/functions/v1/family-storage-maintenance',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||service_key,'apikey',service_key),
    body:=jsonb_build_object('action','sweep','preview',input_preview),timeout_milliseconds:=60000);
end;
$$;

revoke all on function family_private.protect_staged_family_upload_version(),
  family_private.take_family_usage_slot(uuid,text,integer),family_private.limit_burst_media_uploads(),
  family_private.dispatch_family_storage_sweep(boolean) from public,anon,authenticated;

commit;
