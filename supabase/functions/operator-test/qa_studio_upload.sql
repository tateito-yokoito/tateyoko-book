-- Shared TEST only. Keep reservation checks for all other paths.
alter policy family_storage_shared_bucket_insert on storage.objects
with check (public.family_shared_bucket_upload_allowed(bucket_id,name)
 or (bucket_id in ('photos','audio') and name like 'interview-work/%'
     and book_studio.media_access(bucket_id,name,true)));
