begin;
create or replace function public.set_family_record_audience(input_kind text,input_record uuid,input_scope text,input_group uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid; subject uuid; owner_id uuid; audience uuid; locked boolean:=false;
begin
  if input_scope is null or input_scope not in ('tree','group','private')
    or ((input_scope='group')<>(input_group is not null)) then raise exception '共有先を確認してください'; end if;
  case input_kind
    when 'profile' then
      select p.family_id,p.id,f.owner_user_id into tree,subject,owner_id from public.persons p join public.families f on f.id=p.family_id where p.id=input_record for update of p;
      if exists(select 1 from public.user_person_links l where l.person_id=subject and l.role='self') then owner_id:=null; end if;
    when 'story' then
      select s.family_id,s.person_id,s.created_by,s.visibility='private' into tree,subject,owner_id,locked from public.family_free_stories s where id=input_record for update;
    when 'fact' then
      select f.family_id,f.person_id,f.created_by into tree,subject,owner_id from public.family_person_profile_facts f where id=input_record for update;
    when 'photo' then
      select p.family_id,p.person_id,p.created_by into tree,subject,owner_id from public.family_timeline_photos p where p.id=input_record and p.ready for update;
    else raise exception '共有対象を選んでください';
  end case;
  if tree is null or not family_private.tree_member(tree,auth.uid())
    or not (owner_id is not distinct from auth.uid() or public.family_ring_is_self(subject))
    or (locked and input_scope<>'private') then raise exception 'この共有先には変更できません' using errcode='42501'; end if;
  if input_group is not null and not exists(select 1 from family_private.sharing_groups g join family_private.sharing_group_members m
    on m.group_id=g.id where g.family_id=tree and g.id=input_group and m.user_id=auth.uid()) then
    raise exception '共有先を確認してください' using errcode='42501'; end if;
  select a.id into audience from family_private.record_audiences a where a.family_id=tree and case input_kind
    when 'profile' then a.profile_id=input_record when 'story' then a.story_id=input_record when 'fact' then a.fact_id=input_record else a.photo_id=input_record end;
  if audience is null then
    insert into family_private.record_audiences(family_id,profile_id,story_id,fact_id,photo_id,scope,changed_by)
      values(tree,case when input_kind='profile' then input_record end,case when input_kind='story' then input_record end,
        case when input_kind='fact' then input_record end,case when input_kind='photo' then input_record end,input_scope,auth.uid()) returning id into audience;
  else
    update family_private.record_audiences set scope=input_scope,changed_by=auth.uid(),changed_at=now() where id=audience;
    delete from family_private.record_audience_groups where audience_id=audience;
  end if;
  if input_group is not null then insert into family_private.record_audience_groups values(audience,input_group); end if;
end;
$$;


-- File metadata and delivery require both the file grant and the parent event grant.
create or replace function public.family_shared_record_visible(input_kind text,input_record uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from family_private.record_audiences a where family_private.audience_allows(a) and case input_kind
   when 'fact' then a.fact_id=input_record and exists(select 1 from public.family_person_profile_facts f
     where f.id=input_record and f.family_id=a.family_id and public.family_tree_person_visible(f.person_id))
   when 'photo' then a.photo_id=input_record and public.family_place_access_allowed() and exists(
     select 1 from public.family_timeline_photos p join family_private.record_audiences parent
       on parent.family_id=p.family_id and
       ((p.fact_id is not null and parent.fact_id=p.fact_id and exists(select 1 from public.family_person_profile_facts f
           where f.id=p.fact_id and f.person_id=p.person_id and f.family_id=p.family_id))
        or (p.profile_event is not null and parent.profile_id=p.person_id))
       where p.id=a.photo_id and p.ready and p.family_id=a.family_id and public.family_tree_person_visible(p.person_id)
       and family_private.audience_allows(parent))
   else false end);
$$;
create policy timeline_explicit_attachment_read on public.family_timeline_photos for select to authenticated
 using(public.family_shared_record_visible('photo',id));

create function public.resolve_family_timeline_attachment(input_media uuid)
returns table(bucket text,path text) language sql stable security invoker set search_path='' as $$
  select 'family-timeline-photos'::text,p.storage_path from public.family_timeline_photos p
  where p.id=input_media and p.ready and public.family_place_access_allowed()
    and not public.family_media_retired('family-timeline-photos',p.storage_path)
    and public.family_storage_access('family-timeline-photos',p.storage_path,false)
    and public.experience_storage_allowed('family-timeline-photos',p.storage_path,false)
    and public.book_milestone_storage_allowed('family-timeline-photos',p.storage_path,false);
$$;
revoke all on function public.resolve_family_timeline_attachment(uuid) from public,anon;
grant execute on function public.resolve_family_timeline_attachment(uuid) to authenticated;
commit;
