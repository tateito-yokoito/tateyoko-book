-- Invoke in a transaction after filling the temporary rotation table from the verified journal.
-- rotation(bucket text, old_path text, new_path text, record_id uuid, sha256 text)
lock table public.family_free_story_media, public.family_timeline_photos, public.media_assets in share row exclusive mode;
do $$
begin
  if exists (select from rotation r left join storage.objects o on (o.bucket_id,o.name)=(r.bucket,r.old_path)
    left join storage.objects n on (n.bucket_id,n.name)=(r.bucket,r.new_path)
    where o.id is null or n.id is null or o.id=n.id or r.sha256 !~ '^[a-f0-9]{64}$'
      or (o.metadata->>'size',o.metadata->>'mimetype') is distinct from (n.metadata->>'size',n.metadata->>'mimetype'))
    then raise exception 'Object inventory mismatch'; end if;
  if exists (select from rotation r where not exists (
    select from public.family_free_story_media m where (m.id,m.storage_bucket,m.storage_path)=(r.record_id,r.bucket,r.old_path)
    union all select from public.family_timeline_photos p where (p.id,p.storage_path)=(r.record_id,r.old_path)
      and r.bucket='family-timeline-photos' and p.ready))
    then raise exception 'Attachment changed after backup'; end if;
end $$;
-- Exclusive DDL locks last until commit. Only update delivery keys, with both
-- sides of a BOOK projection updated together. Other protections stay active.
alter table public.family_free_story_media disable trigger guard_linked_family_story_media;
alter table public.media_assets disable trigger guard_linked_book_story_media;
update public.family_free_story_media m set storage_path=r.new_path from rotation r
where (m.id,m.storage_bucket,m.storage_path)=(r.record_id,r.bucket,r.old_path);
update public.media_assets m set storage_path=r.new_path from rotation r
where m.storage_path=r.old_path and (r.bucket,m.asset_type::text) in (('audio','audio'),('photos','photo'));
update public.family_timeline_photos m set storage_path=r.new_path from rotation r
where (m.id,m.storage_path)=(r.record_id,r.old_path) and r.bucket='family-timeline-photos';
alter table public.media_assets enable trigger guard_linked_book_story_media;
alter table public.family_free_story_media enable trigger guard_linked_family_story_media;
do $$
begin
  if exists(select from public.media_assets m join rotation r on r.old_path=m.storage_path)
    then raise exception 'Unconverted BOOK media'; end if;
end $$;
insert into family_private.retired_media_keys(bucket,path) select bucket,old_path from rotation on conflict do nothing;
