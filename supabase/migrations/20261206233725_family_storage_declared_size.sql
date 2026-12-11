begin;

-- Storage runs the same permission check for resumable uploads before
-- accepting the body. Check the declaration when present. Finalized writes
-- still independently validate and charge the backend's actual byte count.
create function family_private.check_family_upload_declared_size()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  declared_size text:=new.metadata->>'contentLength';
  mime text:=lower(split_part(coalesce(new.metadata->>'mimetype',''),';',1));
  file_limit bigint;
begin
  if new.metadata->>'size' is not null or declared_size is null then return new; end if;
  if new.bucket_id not in ('family-record-media','family-timeline-photos',
      'family-free-media','family-ring-media','family-person-portraits')
    and (new.bucket_id not in ('audio','photos')
      or family_private.family_storage_source(new.bucket_id,new.name) is null) then return new; end if;
  file_limit:=family_private.family_media_file_limit(mime);
  if new.bucket_id='family-person-portraits' then
    file_limit:=case when file_limit=30000000 then 20000000 else 0 end;
  end if;
  if declared_size !~ '^[0-9]{1,18}$' then
    raise exception 'ファイルサイズを確認できません。' using errcode='22023';
  end if;
  if declared_size::bigint not between 1 and file_limit then
    raise exception 'ファイルの形式または1ファイルの保存サイズ上限を確認してください。' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger family_storage_validate_declared_size before insert or update on storage.objects
for each row execute function family_private.check_family_upload_declared_size();
revoke all on function family_private.check_family_upload_declared_size() from public,anon,authenticated;

commit;
