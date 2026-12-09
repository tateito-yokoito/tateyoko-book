begin;

create or replace function public.set_saved_family_trial_sharing(
  input_person uuid,input_token_hash text,input_scope text,input_groups uuid[]
) returns void language plpgsql security definer set search_path='' as $$
declare member_story uuid; target_family uuid; story_ids uuid[]; explicitly_private uuid[];
begin
  select p.family_id into target_family from public.persons p where p.id=input_person
    and public.family_ring_is_self(p.id) and family_private.record_shelf_member(p.family_id);
  if not found then raise insufficient_privilege; end if;
  perform family_private.family_record_check_scope(target_family,input_scope,input_groups);
  select array_agg(l.story_id order by l.story_id),
    array_agg(l.story_id) filter (where answer.private_requested)
    into story_ids,explicitly_private
  from public.guest_trial_ring_claims c
  join public.guest_trial_sessions t on t.id=c.session_id and t.token_hash=input_token_hash
  join public.guest_trial_ring_links l on l.session_id=c.session_id
  join public.guest_trial_answers answer on answer.session_id=c.session_id and answer.question_id=l.question_id
  join public.family_free_stories s on s.id=l.story_id and s.person_id=c.person_id and s.family_id=target_family
  where c.user_id=auth.uid() and c.person_id=input_person and t.expires_at>now();
  if coalesce(cardinality(story_ids),0)<>3 then raise insufficient_privilege; end if;

  foreach member_story in array story_ids loop
    perform 1 from public.family_free_stories s where s.id=member_story for update;
    if not exists(select from family_private.record_audiences a where a.story_id=member_story)
    then
      if member_story=any(coalesce(explicitly_private,'{}')) then
        perform public.set_family_story_sharing(member_story,'private','{}');
      else
        perform public.set_family_story_sharing(member_story,input_scope,input_groups);
      end if;
    end if;
  end loop;
  insert into family_private.first_story_sharing(person_id,scope,group_ids)
  values(input_person,input_scope,coalesce(input_groups,'{}')) on conflict(person_id) do nothing;
end;
$$;
commit;
