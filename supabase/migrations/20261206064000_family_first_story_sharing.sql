begin;

create table family_private.first_story_sharing (
  person_id uuid primary key references public.persons(id) on delete cascade,
  scope text not null check (scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}'
);
alter table family_private.first_story_sharing enable row level security;
revoke all on family_private.first_story_sharing from public,anon,authenticated;

-- A later story inherits the confirmed audience. Removed groups are filtered;
-- neither a new group nor a missing group turns into a wider audience.
create function public.family_first_story_sharing(input_story uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('scope',case when fs.scope='group' and cardinality(active.ids)=0 then 'private' else fs.scope end,
    'group_ids',active.ids)
  from public.family_free_stories s
  join family_private.first_story_sharing fs on fs.person_id=s.person_id
  cross join lateral (select array(
    select g.id from family_private.sharing_groups g
    join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
    where g.family_id=s.family_id and g.id=any(fs.group_ids)
  ) ids) active
  where s.id=input_story and public.family_ring_is_self(s.person_id) and family_private.record_shelf_member(s.family_id)
    and not exists (select from family_private.record_audiences a where a.story_id=s.id);
$$;

create function public.confirm_family_first_story_sharing(input_story uuid,input_scope text,input_groups uuid[])
returns public.family_free_stories language plpgsql security definer set search_path='' as $$
declare result public.family_free_stories;
begin
  result := public.set_family_story_sharing(input_story,input_scope,input_groups);
  insert into family_private.first_story_sharing(person_id,scope,group_ids)
    values(result.person_id,input_scope,coalesce(input_groups,'{}'))
    on conflict(person_id) do nothing;
  return result;
end;
$$;
revoke all on function public.family_first_story_sharing(uuid),public.confirm_family_first_story_sharing(uuid,text,uuid[])
  from public,anon,authenticated;
grant execute on function public.family_first_story_sharing(uuid),public.confirm_family_first_story_sharing(uuid,text,uuid[])
  to authenticated;

commit;
