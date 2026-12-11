begin;

alter table public.family_timeline_photos
  add column asset_type text not null default 'photo' check (asset_type in ('photo','video'));
grant insert(asset_type) on public.family_timeline_photos to authenticated;

update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm']
where id='family-timeline-photos' and not public;

create function public.family_timeline_media_usage(input_family_id uuid)
returns table(photo_count bigint,video_count bigint,used_bytes bigint)
language sql stable security invoker set search_path=pg_catalog as $$
  select count(*) filter(where p.asset_type='photo'),count(*) filter(where p.asset_type='video'),
    coalesce(sum((o.metadata->>'size')::bigint),0)::bigint
  from public.family_timeline_photos p
  join storage.objects o on o.bucket_id='family-timeline-photos' and o.name=p.storage_path
  where p.family_id=input_family_id and p.created_by=(select auth.uid()) and p.ready;
$$;
revoke all on function public.family_timeline_media_usage(uuid) from public,anon;
grant execute on function public.family_timeline_media_usage(uuid) to authenticated;

commit;
