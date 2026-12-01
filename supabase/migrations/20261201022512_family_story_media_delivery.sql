begin;
-- Readers whose access depends on a shared story must pass a fresh RLS
-- check for every download. Storage CDN hits can outlive group membership.
create function public.family_story_requires_checked_delivery(object_bucket text, object_name text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.family_free_story_media m
    join public.family_free_stories s on s.id=m.story_id
    join family_private.record_audiences a on a.story_id=s.id
    where m.storage_path=object_name and m.storage_bucket=object_bucket
      and public.family_free_story_can_read(m.story_id) and family_private.audience_allows(a)
      and m.uploaded_by<>auth.uid() and not public.family_ring_is_self(s.person_id)
      and not public.person_story_co_manager_allowed(s.person_id));
$$;
revoke all on function public.family_story_requires_checked_delivery(text,text) from public,anon;
grant execute on function public.family_story_requires_checked_delivery(text,text) to authenticated;

create policy family_story_checked_delivery on storage.objects as restrictive for select to authenticated
using (not public.family_story_requires_checked_delivery(bucket_id,name)
  or current_setting('request.path',true)='/rpc/resolve_family_story_attachment');

-- SECURITY INVOKER is essential: both the linked record and the exact object
-- must be readable under all current policies, including BOOK and room locks.
create function public.resolve_family_story_attachment(input_media uuid)
returns table(bucket text,path text) language sql stable security invoker set search_path='' as $$
  select m.storage_bucket,m.storage_path from public.family_free_story_media m
    join storage.objects o on o.name=m.storage_path and o.bucket_id=m.storage_bucket
    where m.id=input_media and m.storage_bucket in ('family-free-media','photos','audio');
$$;
revoke all on function public.resolve_family_story_attachment(uuid) from public,anon;
grant execute on function public.resolve_family_story_attachment(uuid) to authenticated;
commit;
