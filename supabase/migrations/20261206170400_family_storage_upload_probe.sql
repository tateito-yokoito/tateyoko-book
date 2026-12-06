create or replace function family_private.apply_family_storage_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  prior family_private.family_storage_objects;
  target uuid;
  actual_bytes bigint;
  mime text;
  file_limit bigint;
  delta bigint;
  capacity bigint;
begin
  if tg_op<>'INSERT' and old.bucket_id in
    ('family-record-media','family-timeline-photos','family-ring-media','family-free-media','audio','photos') then
    select * into prior from family_private.family_storage_objects where object_id=old.id;
  end if;
  if tg_op='DELETE' then
    if prior.object_id is not null then
      update family_private.family_storage_usage set used_bytes=used_bytes-prior.size_bytes where family_id=prior.family_id;
      delete from family_private.family_storage_objects where object_id=prior.object_id;
    end if;
    return old;
  end if;
  if new.bucket_id not in ('family-record-media','family-timeline-photos','family-ring-media','family-free-media',
    'family-person-portraits','audio','photos') and prior.object_id is null then return new; end if;

  if tg_op='UPDATE' and old.id=new.id and old.name=new.name and old.bucket_id=new.bucket_id
    and old.metadata->>'size' is not distinct from new.metadata->>'size'
    and old.metadata->>'mimetype' is not distinct from new.metadata->>'mimetype' then return new; end if;

  target := family_private.family_storage_source(new.bucket_id,new.name);
  if prior.object_id is not null and prior.family_id is distinct from target then
    raise exception '保存済みメディアの保存先は変更できません。' using errcode='42501';
  end if;
  if target is null and new.bucket_id in ('audio','photos') then return new; end if;
  if target is null and new.bucket_id<>'family-person-portraits' then
    raise exception '家系図の保存先を確認できません。' using errcode='42501';
  end if;
  mime := lower(split_part(coalesce(new.metadata->>'mimetype',''),';',1));
  file_limit := family_private.family_media_file_limit(mime);
  if new.bucket_id='family-person-portraits' then file_limit := case when file_limit=30000000 then 20000000 else 0 end; end if;
  -- Storage rolls back a preliminary RLS probe with declared contentLength
  -- before writing the backend's actual size. The probe must not be charged.
  if new.metadata->>'size' is null then return new; end if;
  if new.metadata->>'size' !~ '^[0-9]{1,18}$' then
    raise exception 'ファイルサイズを確認できません。' using errcode='22023';
  end if;
  actual_bytes := (new.metadata->>'size')::bigint;
  if actual_bytes not between 1 and file_limit then
    raise exception 'ファイルの形式または1ファイルの保存サイズ上限を確認してください。' using errcode='22023';
  end if;
  if target is null then return new; end if;
  delta := actual_bytes-coalesce(prior.size_bytes,0);
  insert into family_private.family_storage_usage(family_id) values(target) on conflict do nothing;
  if delta<>0 then
    capacity := 1000000000::bigint + 4000000000::bigint * family_private.family_storage_paid_books(target);
    -- The single quota row serializes concurrent uploads even across users.
    update family_private.family_storage_usage set used_bytes=used_bytes+delta
      where family_id=target and (delta<0 or used_bytes<=capacity-delta);
    if not found then raise exception 'FAMILY_STORAGE_LIMIT: 家系図の保存容量がいっぱいです。不要な記録を削除するか、容量を追加してからお試しください。' using errcode='PT413'; end if;
  end if;
  insert into family_private.family_storage_objects(object_id,family_id,size_bytes)
    values(new.id,target,actual_bytes) on conflict(object_id) do update set size_bytes=excluded.size_bytes;
  return new;
end;
$$;
