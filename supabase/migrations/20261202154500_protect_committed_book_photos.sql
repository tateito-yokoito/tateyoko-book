begin;
-- Storage's upload-prefix policies also match the former uploader after a
-- role is revoked. Once attached, the answer governs access to these bytes.
create function public.question_photo_upload_access(object_path text, changing boolean)
returns boolean language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare d public.book_answer_photo_drafts%rowtype;
begin
  select * into d from public.book_answer_photo_drafts where storage_path=object_path
    and committed_at is not null;
  if not found then return true; end if;
  if changing then
    return not exists(select 1 from public.media_assets where storage_path=object_path and asset_type='photo');
  end if;
  if auth.uid() is distinct from d.user_id then return true; end if;
  if public.book_owner_question_photo_readable(object_path) then return true; end if;
  if public.family_managed(d.book_project_id) then return public.family_answer_visible(d.answer_id); end if;
  if public.is_project_co_manager(d.book_project_id) then
    return exists(select 1 from public.get_co_manager_stories(d.book_project_id) s where s.answer_id=d.answer_id);
  end if;
  return exists(select 1 from public.answers a where a.id=d.answer_id
    and coalesce(a.access_override,'inherit')<>'private_forever'
    and public.family_ring_answer_readable(a.id) and public.person_story_linked_answer_readable(a.id)
    and (public.supporter_can_view_shared_story(d.book_project_id)
      or public.shared_story_recipient_can_view(d.book_project_id)));
end;
$$;
revoke all on function public.question_photo_upload_access(text,boolean) from public,anon;
grant execute on function public.question_photo_upload_access(text,boolean) to authenticated;
create policy attached_book_photo_reader on storage.objects as restrictive for select to authenticated
using (bucket_id<>'photos' or public.question_photo_upload_access(name,false));
create policy attached_book_photo_update on storage.objects as restrictive for update to authenticated
using (bucket_id<>'photos' or public.question_photo_upload_access(name,true))
with check (bucket_id<>'photos' or public.question_photo_upload_access(name,true));
create policy attached_book_photo_delete on storage.objects as restrictive for delete to authenticated
using (bucket_id<>'photos' or public.question_photo_upload_access(name,true));
commit;
