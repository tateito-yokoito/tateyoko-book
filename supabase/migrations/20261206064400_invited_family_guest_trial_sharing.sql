begin;

-- Extend the original claim/replace functions to confirmed self profiles of
-- active tree members, while retaining their other account and trial checks.
do $patch$
declare name text; definition text;
  before_check text := 'and f.owner_user_id=actor';
  after_check text := 'and (f.owner_user_id=actor or family_private.tree_member(f.id,actor))';
begin
  foreach name in array array[
    'public.save_guest_trial_to_ring_internal(text,uuid,smallint)',
    'public.replace_guest_trial_ring_stories_internal(text,uuid)'
  ] loop
    select pg_get_functiondef(to_regprocedure(name)) into definition;
    if definition is null or strpos(definition,before_check)=0
      or strpos(substr(definition,strpos(definition,before_check)+length(before_check)),before_check)>0
      or strpos(definition,'and l.user_id=actor and l.role=''self''')=0
      then raise exception 'Unexpected self check in %',name; end if;
    execute replace(definition,before_check,after_check);
  end loop;
end
$patch$;

create function public.family_trial_story_sharing_choices(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('groups',coalesce(available.groups,'[]'::jsonb),
    'scope',case when pref.scope='group' and cardinality(active.ids)=0 then 'private'
                 when pref.scope is not null then pref.scope
                 when cardinality(active.ids)>0 then 'group' else 'private' end,
    'group_ids',active.ids,'configured',pref.person_id is not null)
  from public.persons p
  left join family_private.first_story_sharing pref on pref.person_id=p.id
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',true) order by g.name,g.id) as groups
    from family_private.sharing_groups g
    join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
    where g.family_id=p.family_id
  ) available
  cross join lateral (select array(
    select (selection.item->>'id')::uuid from jsonb_array_elements(coalesce(available.groups,'[]'::jsonb)) selection(item)
    where pref.person_id is null or (selection.item->>'id')::uuid=any(pref.group_ids)
  ) ids) active
  where p.id=input_person and public.family_ring_is_self(p.id) and family_private.record_shelf_member(p.family_id);
$$;

create function public.set_saved_family_trial_sharing(
  input_person uuid,input_token_hash text,input_scope text,input_groups uuid[]
) returns void language plpgsql security definer set search_path='' as $$
declare member_story uuid; target_family uuid; story_ids uuid[];
begin
  select p.family_id into target_family from public.persons p where p.id=input_person
    and public.family_ring_is_self(p.id) and family_private.record_shelf_member(p.family_id);
  if not found then raise insufficient_privilege; end if;
  perform family_private.family_record_check_scope(target_family,input_scope,input_groups);
  select array_agg(l.story_id order by l.story_id) into story_ids
  from public.guest_trial_ring_claims c
  join public.guest_trial_sessions t on t.id=c.session_id and t.token_hash=input_token_hash
  join public.guest_trial_ring_links l on l.session_id=c.session_id
  join public.family_free_stories s on s.id=l.story_id and s.person_id=c.person_id and s.family_id=target_family
  where c.user_id=auth.uid() and c.person_id=input_person and t.expires_at>now();
  if coalesce(cardinality(story_ids),0)<>3 then raise insufficient_privilege; end if;

  foreach member_story in array story_ids loop
    perform 1 from public.family_free_stories s where s.id=member_story for update;
    if not exists(select from family_private.record_audiences a where a.story_id=member_story)
      then perform public.set_family_story_sharing(member_story,input_scope,input_groups); end if;
  end loop;
  insert into family_private.first_story_sharing(person_id,scope,group_ids)
  values(input_person,input_scope,coalesce(input_groups,'{}')) on conflict(person_id) do nothing;
end;
$$;
revoke all on function public.family_trial_story_sharing_choices(uuid),public.set_saved_family_trial_sharing(uuid,text,text,uuid[])
  from public,anon,authenticated;
grant execute on function public.family_trial_story_sharing_choices(uuid),public.set_saved_family_trial_sharing(uuid,text,text,uuid[])
  to authenticated;

commit;
