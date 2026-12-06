begin;

-- Rows are created only for newly observed uploads or explicit portrait
-- replacements. Existing files of unknown origin are never backfilled.
create table family_private.family_storage_sweep_queue (
  bucket text not null,
  path text not null,
  object_id uuid not null,
  version text,
  eligible_at timestamptz not null,
  claimed_at timestamptz,
  primary key (bucket,path)
);
create index family_storage_sweep_due on family_private.family_storage_sweep_queue(eligible_at);
alter table family_private.family_storage_sweep_queue enable row level security;
revoke all on family_private.family_storage_sweep_queue from public,anon,authenticated;

create function family_private.lock_family_media_reference(input_bucket text,input_path text)
returns void language plpgsql security definer set search_path='' as $$
declare lease timestamptz;
begin
  if input_path is null then return; end if;
  select claimed_at into lease from family_private.family_storage_sweep_queue
    where bucket=input_bucket and path=input_path for update;
  if lease is not null then
    raise exception 'このファイルの保存期限が切れました。もう一度アップロードしてください。' using errcode='PT409';
  end if;
end;
$$;

create function family_private.commit_family_media_reference(input_bucket text,input_path text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if input_path is null then return; end if;
  perform family_private.lock_family_media_reference(input_bucket,input_path);
  if not exists(select from storage.objects o where o.bucket_id=input_bucket and o.name=input_path) then
    raise exception '保存ファイルが見つかりません。もう一度アップロードしてください。' using errcode='PT409';
  end if;
  delete from family_private.family_storage_sweep_queue where bucket=input_bucket and path=input_path;
end;
$$;

create function family_private.observe_family_media_upload()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    delete from family_private.family_storage_sweep_queue where object_id=old.id and bucket=old.bucket_id and path=old.name;
    return old;
  end if;
  if new.bucket_id not in ('family-record-media','family-timeline-photos','family-person-portraits','family-free-media')
    or new.metadata->>'size' is null then return new; end if;
  if tg_op='UPDATE' and old.version is not distinct from new.version and old.name=new.name
    and old.bucket_id=new.bucket_id then return new; end if;
  perform family_private.lock_family_media_reference(new.bucket_id,new.name);
  insert into family_private.family_storage_sweep_queue(bucket,path,object_id,version,eligible_at)
    values(new.bucket_id,new.name,new.id,new.version,now()+interval '24 hours')
    on conflict(bucket,path) do update set object_id=excluded.object_id,version=excluded.version,
      eligible_at=excluded.eligible_at;
  return new;
end;
$$;
create trigger family_storage_observe_upload after insert or update or delete on storage.objects
for each row execute function family_private.observe_family_media_upload();

create function family_private.guard_family_media_references()
returns trigger language plpgsql security definer set search_path='' as $$
declare previous text;
begin
  case tg_table_name
    when 'persons' then
      if tg_op='UPDATE' then
        foreach previous in array array[old.portrait_storage_path,old.portrait_source_storage_path] loop
          if previous is null or previous is not distinct from new.portrait_storage_path
            or previous is not distinct from new.portrait_source_storage_path then continue; end if;
          insert into family_private.family_storage_sweep_queue(bucket,path,object_id,version,eligible_at)
          select o.bucket_id,o.name,o.id,o.version,now()+interval '7 days' from storage.objects o
          where o.bucket_id='family-person-portraits' and o.name=previous
            and split_part(o.name,'/',2)=new.id::text
          on conflict(bucket,path) do update set eligible_at=excluded.eligible_at
          where family_storage_sweep_queue.claimed_at is null;
        end loop;
        if new.portrait_storage_path is distinct from old.portrait_storage_path then
          perform family_private.commit_family_media_reference('family-person-portraits',new.portrait_storage_path);
        end if;
        if new.portrait_source_storage_path is distinct from old.portrait_source_storage_path then
          perform family_private.commit_family_media_reference('family-person-portraits',new.portrait_source_storage_path);
        end if;
      else
        perform family_private.commit_family_media_reference('family-person-portraits',new.portrait_storage_path);
        perform family_private.commit_family_media_reference('family-person-portraits',new.portrait_source_storage_path);
      end if;
    when 'family_record_assets' then
      if new.ready then
        perform family_private.commit_family_media_reference('family-record-media',
          public.family_record_media_path(new.owner_user_id,new.id,null));
        if new.adjustment_id is not null then
          perform family_private.commit_family_media_reference('family-record-media',
            public.family_record_media_path(new.owner_user_id,new.id,new.adjustment_id));
        end if;
      end if;
    when 'family_timeline_photos' then
      if new.ready and new.record_asset_id is null then
        perform family_private.commit_family_media_reference('family-timeline-photos',new.storage_path);
      end if;
    when 'family_free_story_media' then
      if new.storage_bucket='family-free-media' and new.record_asset_id is null then
        perform family_private.commit_family_media_reference(new.storage_bucket,new.storage_path);
      end if;
  end case;
  return new;
end;
$$;
create trigger family_storage_guard_portrait before insert or update of portrait_storage_path,portrait_source_storage_path on public.persons
for each row execute function family_private.guard_family_media_references();
create trigger family_storage_guard_record before insert or update of ready,adjustment_id on public.family_record_assets
for each row execute function family_private.guard_family_media_references();
create trigger family_storage_guard_timeline before insert or update of ready,storage_path on public.family_timeline_photos
for each row execute function family_private.guard_family_media_references();
create trigger family_storage_guard_free_media before insert or update of storage_path,storage_bucket on public.family_free_story_media
for each row execute function family_private.guard_family_media_references();

create function family_private.family_storage_sweep_eligible(input_bucket text,input_path text,input_id uuid,input_version text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from storage.objects o where o.bucket_id=input_bucket and o.name=input_path
    and o.id=input_id and o.version is not distinct from input_version)
  and not exists(select from storage.s3_multipart_uploads u where u.bucket_id=input_bucket and u.key=input_path)
  and case input_bucket
    when 'family-record-media' then exists(select from public.family_record_assets a
      where split_part(input_path,'/',1)=a.owner_user_id::text and split_part(input_path,'/',2)=a.id::text
      and not a.ready and a.removed_at is null and family_private.family_storage_unreferenced_record(a.id))
    when 'family-timeline-photos' then exists(select from public.family_timeline_photos t
      where t.storage_path=input_path and not t.ready and t.record_asset_id is null)
    when 'family-person-portraits' then not exists(select from public.persons p
      where p.portrait_storage_path=input_path or p.portrait_source_storage_path=input_path)
      and not exists(select from family_private.profile_edit_drafts d where d.patch->>'portrait_storage_path'=input_path
        or d.patch->>'portrait_source_storage_path'=input_path)
    when 'family-free-media' then exists(select from public.family_free_stories s where s.id::text=split_part(input_path,'/',2))
      and not exists(select from public.family_free_story_media m where m.storage_path=input_path)
      and not exists(select from public.media_assets m where m.storage_path=input_path)
    else false end;
$$;

-- Reviews and claims use identical eligibility. Claims lock the reference
-- gate until the Storage remove callback succeeds or the runner releases it.
create or replace function public.family_storage_cleanup_candidates()
returns table(bucket text,path text) language sql stable security definer set search_path='' as $$
  select q.bucket,q.path from family_private.family_storage_sweep_queue q
  where q.eligible_at<=now() and (q.claimed_at is null or q.claimed_at<now()-interval '1 hour')
    and family_private.family_storage_sweep_eligible(q.bucket,q.path,q.object_id,q.version)
  order by q.eligible_at,q.bucket,q.path limit 100;
$$;
create function public.claim_family_storage_cleanup(input_bucket text,input_path text)
returns boolean language plpgsql security definer set search_path='' as $$
declare target family_private.family_storage_sweep_queue;
begin
  select * into target from family_private.family_storage_sweep_queue
    where bucket=input_bucket and path=input_path and eligible_at<=now() for update;
  if not found or (target.claimed_at is not null and target.claimed_at>=now()-interval '1 hour')
    or not family_private.family_storage_sweep_eligible(input_bucket,input_path,target.object_id,target.version)
    then return false; end if;
  update family_private.family_storage_sweep_queue set claimed_at=now()
    where bucket=input_bucket and path=input_path;
  return true;
end;
$$;

create function public.finish_family_storage_cleanup(input_bucket text,input_path text)
returns void language sql security definer set search_path='' as $$
  update family_private.family_storage_sweep_queue set claimed_at=null
  where bucket=input_bucket and path=input_path;
$$;

revoke all on function family_private.lock_family_media_reference(text,text),
  family_private.commit_family_media_reference(text,text),
  family_private.observe_family_media_upload(),family_private.guard_family_media_references(),
  family_private.family_storage_sweep_eligible(text,text,uuid,text),
  public.claim_family_storage_cleanup(text,text),public.finish_family_storage_cleanup(text,text)
  from public,anon,authenticated;
grant execute on function public.claim_family_storage_cleanup(text,text),public.finish_family_storage_cleanup(text,text)
  to service_role;

update storage.buckets set allowed_mime_types=array[
  'image/jpeg','image/png','image/webp','audio/mp4','audio/webm','audio/mpeg',
  'audio/aac','audio/ogg','audio/wav','audio/x-wav']
where id='family-free-media';

commit;
