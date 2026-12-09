begin;

-- The uploader owns the Storage object, but the photograph belongs to the
-- answer. Resolve this exact attachment before granting the BOOK owner read.
create function public.book_owner_question_photo_readable(object_path text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists (
    select 1 from public.book_answer_photo_drafts d
    join public.media_assets m on m.answer_id=d.answer_id and m.storage_path=d.storage_path
    join public.answers a on a.id=m.answer_id and a.book_project_id=d.book_project_id
    join public.book_projects b on b.id=a.book_project_id
    where d.storage_path=object_path and d.committed_at is not null and m.asset_type='photo'
      and b.owner_user_id=auth.uid() and a.user_question_id=d.user_question_id
      and public.experience_data_allowed(b.id,false)
      and public.family_ring_answer_readable(a.id) and public.person_story_linked_answer_readable(a.id)
      and (not public.family_managed(b.id) or public.family_answer_visible(a.id))
  );
$$;
revoke all on function public.book_owner_question_photo_readable(text) from public,anon;
grant execute on function public.book_owner_question_photo_readable(text) to authenticated;
create policy book_owner_committed_question_photo on storage.objects for select to authenticated
using (bucket_id='photos' and public.book_owner_question_photo_readable(name));

commit;
