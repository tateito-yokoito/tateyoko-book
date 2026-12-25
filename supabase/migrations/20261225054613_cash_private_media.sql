begin;
drop policy cash_read on storage.objects;
drop policy cash_write on storage.objects;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('cash-studio','cash-studio',false,52428800,array['audio/mp4','image/jpeg']);
create policy cash_read on storage.objects for select to authenticated using
 (bucket_id='cash-studio' and book_studio.cash_file(name,false));
create policy cash_write on storage.objects for insert to authenticated with check
 (bucket_id='cash-studio' and book_studio.cash_file(name,true));
create policy cash_authenticated on storage.objects as restrictive for all to anon using
 (bucket_id<>'cash-studio') with check (bucket_id<>'cash-studio');
create policy cash_guard on storage.objects as restrictive for all to authenticated using
 (bucket_id<>'cash-studio' or book_studio.cash_file(name,false))
 with check (bucket_id<>'cash-studio' or book_studio.cash_file(name,true));
create policy cash_immutable on storage.objects as restrictive for update to authenticated using
 (bucket_id<>'cash-studio') with check (bucket_id<>'cash-studio');
create policy cash_keep on storage.objects as restrictive for delete to authenticated using
 (bucket_id<>'cash-studio');
commit;
