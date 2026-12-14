insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tsumugi-demo-media', 'tsumugi-demo-media', false, 200000000,
  array['image/jpeg','image/png','image/webp','audio/mp4','audio/mpeg','audio/webm',
        'audio/ogg','audio/wav','audio/wave','audio/aac','audio/x-m4a','audio/x-wav']
);

-- Only the publication Edge Function can create objects or sign access to this bucket.
create policy "Tsumugi demo media is service managed"
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'tsumugi-demo-media')
  with check (bucket_id <> 'tsumugi-demo-media');
