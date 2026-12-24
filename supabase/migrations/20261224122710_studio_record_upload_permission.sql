begin;

alter table book_studio.record_uploads add column reserved_by uuid references auth.users(id);

-- The existing authenticated Storage API accepts only the exact original
-- for a reservation made by the currently active operator.
create function book_studio.can_upload_record(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from book_studio.record_uploads u
    join public.family_record_assets a on a.id=u.asset_id
    join book_studio.drafts d on d.project=u.project and d.stage='editing'
    join public.admin_users admin on admin.user_id=u.reserved_by and admin.is_active and admin.role in ('owner','operator')
    where u.reserved_by=auth.uid() and u.verified_at is null and a.studio_pending
      and a.owner_user_id=d.account
      and input_path=a.owner_user_id::text||'/'||a.id::text||'/original'
      and exists(select from book_studio.operator_sessions s
        where s.actor=u.reserved_by and s.recipient=d.account and s.project=d.project and s.mode='studio'
          and s.closed is null and s.expires>now())
  );
$$;
revoke all on function book_studio.can_upload_record(text) from public,anon,authenticated;
grant execute on function book_studio.can_upload_record(text) to authenticated;

create policy studio_pending_record_upload on storage.objects for insert to authenticated
with check (bucket_id='family-record-media' and book_studio.can_upload_record(name));

alter policy family_record_media_owner_guard on storage.objects with check (
  bucket_id <> 'family-record-media' or book_studio.can_upload_record(name) or (
    array_length(storage.foldername(name),1)=2
    and (storage.foldername(name))[1]=(select auth.uid())::text
    and exists(select from public.family_record_assets a
      where a.owner_user_id=(select auth.uid()) and split_part(name,'/',2)=a.id::text
        and (storage.filename(name)='original' or (a.asset_type='photo' and storage.filename(name)~'^adjusted-[0-9a-f-]{36}$')))
  )
);

commit;
