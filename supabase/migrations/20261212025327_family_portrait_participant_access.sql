begin;

-- Download only the current display crop for people in the viewer's tree.
-- The owner policy remains responsible for the editable original.
create function family_private.tree_portrait_readable(object_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.persons p
    where p.id = case
      when split_part(object_path, '/', 2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then split_part(object_path, '/', 2)::uuid
    end
      and p.portrait_storage_path = object_path
      and p.portrait_source_storage_path is distinct from object_path
      and family_private.tree_member(p.family_id, (select auth.uid()))
      and not exists (
        select 1 from family_private.person_dispositions d where d.person_id = p.id
      )
  );
$$;

revoke all on function family_private.tree_portrait_readable(text) from public, anon, authenticated;
grant execute on function family_private.tree_portrait_readable(text) to authenticated;

create policy family_person_portrait_tree_member_read
on storage.objects for select to authenticated
using (
  bucket_id = 'family-person-portraits'
  and not storage.allow_any_operation(array['object.sign', 'object.sign_many'])
  and family_private.tree_portrait_readable(storage.objects.name)
);

commit;
