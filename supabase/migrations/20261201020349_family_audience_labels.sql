begin;
create function public.family_story_audience(input_story uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('scope',case when s.visibility='private' then 'private' else coalesce(a.scope,'private') end,
   'locked',s.visibility='private','groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name))
     from family_private.record_audience_groups ag join family_private.sharing_groups g on g.id=ag.group_id
     where ag.audience_id=a.id and s.visibility<>'private'),'[]'::jsonb))
 from public.family_free_stories s left join family_private.record_audiences a on a.story_id=s.id
 where s.id=input_story and public.family_free_story_can_read(s.id);
$$;
create function family_private.default_family_audience() returns trigger language plpgsql security definer set search_path='' as $$
declare target_group uuid; audience uuid; available uuid[];
begin
  if auth.uid() is null or auth.uid()<>new.created_by then return new; end if;
  if tg_table_name='family_free_stories' then
    if new.visibility='private' then return new; end if;
  end if;
  select array_agg(g.id) into available from family_private.sharing_groups g join family_private.sharing_group_members m
    on m.group_id=g.id where g.family_id=new.family_id and m.user_id=auth.uid() and family_private.tree_member(g.family_id,auth.uid());
  -- With more than one possible audience the author must choose a destination.
  if cardinality(available) is distinct from 1 then return new; end if;
  target_group:=available[1];
  insert into family_private.record_audiences(family_id,story_id,fact_id,scope,changed_by)
    values(new.family_id,case when tg_table_name='family_free_stories' then new.id end,
      case when tg_table_name='family_person_profile_facts' then new.id end,'group',auth.uid())
    returning id into audience;
  insert into family_private.record_audience_groups values(audience,target_group);
  return new;
end;
$$;
create trigger family_new_story_audience after insert on public.family_free_stories for each row execute function family_private.default_family_audience();
create trigger family_new_fact_audience after insert on public.family_person_profile_facts for each row execute function family_private.default_family_audience();
revoke all on function family_private.default_family_audience() from public,anon,authenticated;
revoke all on function public.family_story_audience(uuid) from public,anon;
grant execute on function public.family_story_audience(uuid) to authenticated;
commit;
