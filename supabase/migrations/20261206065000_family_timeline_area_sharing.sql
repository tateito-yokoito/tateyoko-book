begin;

create table family_private.person_timeline_scopes (
  person_id uuid primary key references public.persons(id) on delete cascade,
  scope text not null check(scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}',
  check((scope='group')=(cardinality(group_ids)>0))
);
alter table family_private.person_timeline_scopes enable row level security;
revoke all on family_private.person_timeline_scopes from public,anon,authenticated;

create function family_private.can_manage_person_timeline(input_person uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(
    select from public.persons p join public.families f on f.id=p.family_id
    where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id)
      and (public.family_ring_is_self(p.id) or (
        f.owner_user_id=auth.uid() and not exists(
          select from public.user_person_links l where l.person_id=p.id and l.role='self'
        )
      ))
  );
$$;

create function public.family_person_timeline_area(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('can_edit',family_private.can_manage_person_timeline(p.id),
    'scope',coalesce(s.scope,'tree'),'group_ids',array(
      select g.id from family_private.sharing_groups g where g.family_id=p.family_id and g.id=any(s.group_ids)
      and (family_private.can_manage_person_timeline(p.id) or exists(
        select from family_private.sharing_group_members m where m.user_id=auth.uid() and m.group_id=g.id
      ))
    ),
    'groups',coalesce((
      select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',can_select) order by g.name,g.id)
      from family_private.sharing_groups g
      cross join lateral (select exists(
        select from family_private.sharing_group_members m where m.user_id=auth.uid() and m.group_id=g.id
      ) can_select) selected
      where g.family_id=p.family_id and (selected.can_select or (
        family_private.can_manage_person_timeline(p.id) and g.id=any(s.group_ids)
      ))
    ),'[]'::jsonb))
  from public.persons p left join family_private.person_timeline_scopes s on s.person_id=p.id
  where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id);
$$;

create function public.set_family_person_timeline_area(input_person uuid,input_scope text,input_groups uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare target_family uuid;
begin
  select p.family_id into target_family from public.persons p where p.id=input_person
    and family_private.can_manage_person_timeline(p.id) for update;
  if not found then raise insufficient_privilege; end if;
  perform family_private.family_record_check_scope(target_family,input_scope,input_groups);
  insert into family_private.person_timeline_scopes(person_id,scope,group_ids)
    values(input_person,input_scope,coalesce(input_groups,'{}'))
    on conflict(person_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

create function family_private.family_person_timeline_area_allows(input_family uuid,input_person uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select family_private.record_shelf_person(input_family,input_person) and not exists(
    select from family_private.person_timeline_scopes s where s.person_id=input_person
      and not family_private.family_record_scope_allows(input_family,s.scope,s.group_ids)
  );
$$;

-- Legacy events keep their original visibility. Newly registered events retain
-- both the author's audience and the person page's audience on every read.
alter policy family_collaborative_fact_read_guard on public.family_person_profile_facts using (
  not collaborative or (created_by=auth.uid() and family_private.record_shelf_member(family_id))
  or (family_private.family_person_timeline_area_allows(family_id,person_id) and public.family_shared_record_visible('fact',id))
);

-- Preserve legacy attachments and apply the parent event read policy to
-- attachments on collaborative events, including reference-backed ones.
create function family_private.family_collaborative_timeline_attachment_allows(input_fact uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not exists(
    select from public.family_person_profile_facts f where f.id=input_fact and f.collaborative
      and not ((f.created_by=auth.uid() and family_private.record_shelf_member(f.family_id))
       or (family_private.family_person_timeline_area_allows(f.family_id,f.person_id) and public.family_shared_record_visible('fact',f.id)))
  );
$$;
create policy family_collaborative_timeline_attachment_read_guard on public.family_timeline_photos
  as restrictive for select to authenticated
  using(family_private.family_collaborative_timeline_attachment_allows(fact_id));

revoke all on function family_private.can_manage_person_timeline(uuid),
  public.family_person_timeline_area(uuid),public.set_family_person_timeline_area(uuid,text,uuid[]),
  family_private.family_person_timeline_area_allows(uuid,uuid),family_private.family_collaborative_timeline_attachment_allows(uuid)
 from public,anon,authenticated;
grant execute on function public.family_person_timeline_area(uuid),
  public.set_family_person_timeline_area(uuid,text,uuid[]),family_private.family_person_timeline_area_allows(uuid,uuid),
  family_private.family_collaborative_timeline_attachment_allows(uuid)
 to authenticated;

commit;
