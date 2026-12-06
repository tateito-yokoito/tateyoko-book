begin;

create function family_private.write_collaborative_audience(input_family uuid,input_kind text,input_id uuid,
  input_scope text,input_groups uuid[]) returns void language plpgsql set search_path='' as $$
declare new_audience uuid;
begin
  perform family_private.family_record_check_scope(input_family,input_scope,input_groups);
  if input_kind='story' then
    insert into family_private.record_audiences(family_id,story_id,scope,changed_by)
      values(input_family,input_id,input_scope,auth.uid())
    on conflict(story_id) do update set scope=excluded.scope,changed_by=excluded.changed_by,changed_at=now()
      returning id into new_audience;
  elsif input_kind='fact' then
    insert into family_private.record_audiences(family_id,fact_id,scope,changed_by)
      values(input_family,input_id,input_scope,auth.uid())
    on conflict(fact_id) do update set scope=excluded.scope,changed_by=excluded.changed_by,changed_at=now()
      returning id into new_audience;
  else raise exception '共有対象を確認してください' using errcode='22023'; end if;
  delete from family_private.record_audience_groups g where g.audience_id=new_audience;
  insert into family_private.record_audience_groups(audience_id,group_id)
    select distinct new_audience,chosen.group_id from unnest(input_groups) chosen(group_id);
end;
$$;

create function public.family_story_sharing_choices(input_story uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'scope',coalesce(a.scope,'private'),
   'group_ids',array(select group_id from family_private.record_audience_groups ag where ag.audience_id=a.id),
   'configured',a.id is not null,
   'groups',coalesce((
     select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',true) order by g.name,g.id)
     from family_private.sharing_groups g join family_private.sharing_group_members m
       on m.group_id=g.id and m.user_id=auth.uid()
     where g.family_id=s.family_id
   ),'[]')
 )
 from public.family_free_stories s left join family_private.record_audiences a on a.story_id=s.id
 where s.id=input_story and public.family_ring_is_self(s.person_id)
   and family_private.record_shelf_member(s.family_id);
$$;

create function public.set_family_story_sharing(input_story uuid,input_scope text,input_groups uuid[] default '{}')
returns public.family_free_stories language plpgsql security definer set search_path='' as $$
declare story public.family_free_stories;
begin
  select s.* into story from public.family_free_stories s where s.id=input_story
    and public.family_ring_is_self(s.person_id) and family_private.record_shelf_member(s.family_id) for update;
  if not found then raise insufficient_privilege; end if;
  update public.family_free_stories set visibility=case when input_scope='private' then 'private' else 'family' end
    where id=input_story returning * into story;
  perform family_private.write_collaborative_audience(story.family_id,'story',story.id,input_scope,input_groups);
  return story;
end;
$$;

revoke all on function family_private.write_collaborative_audience(uuid,text,uuid,text,uuid[]),
 public.family_story_sharing_choices(uuid),public.set_family_story_sharing(uuid,text,uuid[])
 from public,anon,authenticated;
grant execute on function public.family_story_sharing_choices(uuid),public.set_family_story_sharing(uuid,text,uuid[])
 to authenticated;

commit;
