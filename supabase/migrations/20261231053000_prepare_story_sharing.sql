begin;

-- Explicit write entry point for BOOK and trial onboarding. Pure reads stay pure.
create function public.prepare_story_sharing(input_person uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  tree uuid;
  area jsonb;
  groups_with_status jsonb;
begin
  if not public.family_ring_is_self(input_person) then return null; end if;
  select p.family_id into tree from public.persons p where p.id=input_person;
  if tree is null or not family_private.record_shelf_member(tree) then return null; end if;

  -- Serialize with the family app. Never re-enrol a former member or create a
  -- second group for a tree that already has a manually selected arrangement.
  perform 1 from public.families where id=tree and owner_user_id=auth.uid() for update;
  if found and (not exists (select from family_private.sharing_groups g where g.family_id=tree)
    or exists (select from family_private.sharing_groups g
      join family_private.sharing_group_members m on m.group_id=g.id
      where g.family_id=tree and g.is_initial and g.awaiting_owner_profile and m.user_id=auth.uid()))
  then
    perform public.ensure_initial_family_group(tree);
  end if;

  area:=public.family_person_ring_area(input_person);
  if area is null then return null; end if;
  select jsonb_agg(item || jsonb_build_object('solo_admin',exists(
    select from family_private.sharing_group_members me
    where me.group_id=(item->>'id')::uuid and me.user_id=auth.uid() and me.is_admin
      and not exists (select from family_private.sharing_group_members other
        where other.group_id=me.group_id and other.user_id<>me.user_id)
  )) order by pos) into groups_with_status
  from jsonb_array_elements(area->'groups') with ordinality as entries(item,pos);
  return area || jsonb_build_object('groups',coalesce(groups_with_status,'[]'::jsonb));
end;
$$;
revoke all on function public.prepare_story_sharing(uuid) from public,anon;
grant execute on function public.prepare_story_sharing(uuid) to authenticated;
commit;
