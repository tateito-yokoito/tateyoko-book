begin;

create table family_private.contextual_ring_stories (
  story_id uuid primary key references public.family_free_stories(id) on delete cascade
);
alter table family_private.contextual_ring_stories enable row level security;
revoke all on family_private.contextual_ring_stories from public,anon,authenticated;

create or replace function public.set_family_story_sharing(input_story uuid,input_scope text,input_groups uuid[] default '{}')
returns public.family_free_stories language plpgsql security definer set search_path='' as $$
declare story public.family_free_stories;
begin
  select s.* into story from public.family_free_stories s where s.id=input_story
    and public.family_ring_is_self(s.person_id) and family_private.record_shelf_member(s.family_id) for update;
  if not found then raise insufficient_privilege; end if;
  update public.family_free_stories set visibility=case when input_scope='private' then 'private' else 'family' end
    where id=input_story returning * into story;
  perform family_private.write_collaborative_audience(story.family_id,'story',story.id,input_scope,input_groups);
  insert into family_private.contextual_ring_stories(story_id) values(story.id) on conflict do nothing;
  return story;
end;
$$;

create function public.set_family_person_ring_area(input_person uuid,input_scope text,input_groups uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare target_family uuid;
begin
  select p.family_id into target_family from public.persons p where p.id=input_person
    and public.family_ring_is_self(p.id) and family_private.record_shelf_person(p.family_id,p.id) for update;
  if not found then raise insufficient_privilege; end if;
  perform family_private.family_record_check_scope(target_family,input_scope,input_groups);
  insert into family_private.first_story_sharing(person_id,scope,group_ids)
    values(input_person,input_scope,coalesce(input_groups,'{}'))
    on conflict(person_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

create function public.family_person_ring_area(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.family_trial_story_sharing_choices(input_person)||jsonb_build_object('can_edit',true)
  where public.family_ring_is_self(input_person);
$$;

-- Every family read of new stories, including audio and photo delivery,
-- intersects the individual audience with any saved area setting.
create or replace function public.family_free_story_can_read(input_story_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.family_place_access_allowed() and exists(select 1 from public.family_free_stories s
    join public.persons p on p.id=s.person_id and p.family_id=s.family_id
    join public.families f on f.id=s.family_id
    left join family_private.record_audiences a on a.story_id=s.id and a.family_id=s.family_id
    left join family_private.contextual_ring_stories managed on managed.story_id=s.id
    left join family_private.first_story_sharing area on area.person_id=s.person_id
    where s.id=input_story_id and (public.family_ring_is_self(s.person_id)
      or (s.visibility='family' and (
        (managed.story_id is null and (
          (s.created_by=auth.uid() and f.owner_user_id=auth.uid())
          or public.person_story_co_manager_allowed(s.person_id)
          or family_private.audience_allows(a)))
        or (managed.story_id is not null and family_private.audience_allows(a)
          and (area.person_id is null or family_private.family_record_scope_allows(s.family_id,area.scope,area.group_ids)))
      ))));
$$;

revoke all on function public.family_person_ring_area(uuid),public.set_family_person_ring_area(uuid,text,uuid[])
  from public,anon,authenticated;
grant execute on function public.family_person_ring_area(uuid),public.set_family_person_ring_area(uuid,text,uuid[])
  to authenticated;

commit;
