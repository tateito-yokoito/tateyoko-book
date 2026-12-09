begin;

-- Existing files remain readable. New uploads in these two direct-to-Storage
-- paths are inspected before their record is published.
alter table family_private.family_storage_objects add column verified_version text;
update family_private.family_storage_objects a set verified_version=o.version
from storage.objects o where o.id=a.object_id;

create function public.family_storage_unverified_upload(input_bucket text,input_path text,input_actor uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',o.id,'version',o.version,
    'mime',lower(split_part(o.metadata->>'mimetype',';',1)), 'verified',a.verified_version=o.version)
  from storage.objects o join family_private.family_storage_objects a on a.object_id=o.id
  where o.bucket_id=input_bucket and o.name=input_path and split_part(o.name,'/',1)=input_actor::text
    and o.bucket_id in ('family-record-media','family-timeline-photos')
    and family_private.tree_member(a.family_id,input_actor);
$$;

create function public.family_storage_confirm_upload_inspection(input_object uuid,input_version text)
returns boolean language sql volatile security definer set search_path='' as $$
  with verified as (
    update family_private.family_storage_objects a set verified_version=input_version
    from storage.objects o
    where o.id=input_object and a.object_id=o.id and o.version=input_version
      and o.bucket_id in ('family-record-media','family-timeline-photos')
    returning 1)
  select exists(select from verified);
$$;

create function family_private.require_inspected_family_upload()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  paths text[];
  bucket text;
begin
  if not new.ready then return new; end if;
  if tg_table_name='family_record_assets' then
    if tg_op='UPDATE' and old.ready and old.adjustment_id is not distinct from new.adjustment_id then return new; end if;
    bucket:='family-record-media';
    paths:=array[public.family_record_media_path(new.owner_user_id,new.id,null)];
    if new.adjustment_id is not null then
      paths:=array_append(paths,public.family_record_media_path(new.owner_user_id,new.id,new.adjustment_id));
    end if;
  else
    if new.record_asset_id is not null then return new; end if;
    if tg_op='UPDATE' and old.ready and old.storage_path=new.storage_path then return new; end if;
    bucket:='family-timeline-photos';
    paths:=array[new.storage_path];
  end if;
  if exists(select from unnest(paths) p(path) where not exists(
    select from storage.objects o join family_private.family_storage_objects a on a.object_id=o.id
    where o.bucket_id=bucket and o.name=p.path and a.verified_version is not distinct from o.version
  )) then raise exception '保存したファイルの形式を確認できませんでした。' using errcode='PT422'; end if;
  return new;
end;
$$;
create trigger family_records_require_inspected_upload before insert or update of ready,adjustment_id
on public.family_record_assets for each row execute function family_private.require_inspected_family_upload();
create trigger family_timeline_requires_inspected_upload before insert or update of ready,storage_path
on public.family_timeline_photos for each row execute function family_private.require_inspected_family_upload();

-- Upload retries are allowed while an attachment is staged. Publishing pins
-- the exact version and prevents a later direct overwrite of the viewed file.
create function family_private.protect_inspected_timeline_version()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.bucket_id='family-timeline-photos' and new.metadata->>'size' is not null
    and old.version is distinct from new.version and exists(
      select from public.family_timeline_photos t where t.storage_path=old.name and t.ready
    ) then raise exception '保存済みの添付ファイルは上書きできません。' using errcode='PT409'; end if;
  return new;
end;
$$;
create trigger family_timeline_protect_inspected_version before update on storage.objects
for each row execute function family_private.protect_inspected_timeline_version();

revoke all on function public.family_storage_unverified_upload(text,text,uuid),
  public.family_storage_confirm_upload_inspection(uuid,text),
  family_private.require_inspected_family_upload(),family_private.protect_inspected_timeline_version() from public,anon,authenticated;
grant execute on function public.family_storage_unverified_upload(text,text,uuid),
  public.family_storage_confirm_upload_inspection(uuid,text) to service_role;

commit;
