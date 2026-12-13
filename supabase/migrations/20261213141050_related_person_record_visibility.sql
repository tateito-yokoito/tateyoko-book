begin;

-- A legacy self link can be created by the account on unmanaged people.
-- The added audience requires a server-verified identity for this exact person.
create function family_private.related_person_account(input_family uuid,input_person uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select family_private.record_shelf_person(input_family,input_person)
    and public.family_ring_is_self(input_person)
    and (
      exists(select from public.family_subject_bindings b
        where b.person_id=input_person and b.subject_user_id=auth.uid())
      or exists(select from public.family_memberships m
        join family_private.household_invites i on i.family_id=m.family_id and i.person_id=m.person_id
          and i.accepted_by=m.user_id and i.include_family and i.accepted_at is not null
        where m.family_id=input_family and m.person_id=input_person and m.user_id=auth.uid()
          and m.status='active' and m.accepted_at is not null and m.revoked_at is null)
    );
$$;
revoke all on function family_private.related_person_account(uuid,uuid) from public,anon,authenticated;

-- Access for the verified person applies in their own context, in addition to the
-- existing audience. Both item-level and page-level private scopes block this exception.
create or replace function family_private.read_family_record_context(
  input_person uuid,input_asset uuid default null
) returns setof public.family_record_assets language sql stable set search_path='' as $$
  select a.*
  from public.persons p
  join public.family_record_people link on link.person_id=p.id
  join public.family_record_assets a on a.id=link.record_id and a.family_id=p.family_id and a.ready
  left join family_private.record_asset_scopes aset on aset.asset_id=a.id
  left join family_private.person_record_scopes page on page.person_id=p.id
  where p.id=input_person and (input_asset is null or a.id=input_asset)
    and family_private.record_shelf_person(p.family_id,p.id)
    and (a.owner_user_id=auth.uid() or
      family_private.family_record_scope_allows(a.family_id,coalesce(aset.scope,'private'),aset.group_ids)
      or (a.removed_at is null and family_private.related_person_account(p.family_id,p.id)
        and coalesce(aset.scope,'private') <> 'private' and coalesce(page.scope,'tree') <> 'private'))
    and (public.family_ring_is_self(p.id) or
      family_private.family_record_scope_allows(p.family_id,coalesce(page.scope,'tree'),page.group_ids));
$$;

create or replace function public.list_family_timeline_with_people(input_person uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(f)||jsonb_build_object('related_person_ids',array(
    select linked.person_id from family_private.timeline_fact_people linked
    where linked.fact_id=f.id and family_private.record_shelf_person(f.family_id,linked.person_id)
      and (f.created_by=auth.uid() or family_private.family_person_timeline_area_allows(f.family_id,linked.person_id))
    order by linked.person_id
  ))
  from public.family_person_profile_facts f
  join public.persons target on target.id=input_person and target.family_id=f.family_id
  left join family_private.record_audiences audience on audience.fact_id=f.id and audience.family_id=f.family_id
  left join family_private.person_timeline_scopes source_scope on source_scope.person_id=f.person_id
  left join family_private.person_timeline_scopes target_scope on target_scope.person_id=input_person
  where f.collaborative and f.removed_at is null
    and family_private.record_shelf_person(f.family_id,input_person)
    and family_private.record_shelf_person(f.family_id,f.person_id)
    and (f.person_id=input_person or exists(
      select from family_private.timeline_fact_people linked where linked.fact_id=f.id and linked.person_id=input_person))
    and (f.created_by=auth.uid() or (family_private.family_person_timeline_area_allows(f.family_id,input_person)
      and public.family_shared_record_visible('fact',f.id))
      or (family_private.related_person_account(f.family_id,input_person) and coalesce(audience.scope,'private') <> 'private'
        and coalesce(source_scope.scope,'tree') <> 'private' and coalesce(target_scope.scope,'tree') <> 'private'))
  order by f.event_year,f.event_month,f.event_day,f.id;
$$;

commit;
