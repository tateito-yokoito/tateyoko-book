begin;

create table family_private.person_bookshelf_scopes (
  person_id uuid primary key references public.persons(id) on delete cascade,
  scope text not null check(scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}',
  check((scope='group')=(cardinality(group_ids)>0))
);
alter table family_private.person_bookshelf_scopes enable row level security;
revoke all on family_private.person_bookshelf_scopes from public,anon,authenticated;

create function public.family_person_bookshelf_area(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('can_edit',true,
    'scope',coalesce(s.scope,case when cardinality(subject_groups.ids)>0 then 'group' else 'private' end),
    'group_ids',coalesce(s.group_ids,subject_groups.ids),'groups',subject_groups.items)
  from public.persons p left join family_private.person_bookshelf_scopes s on s.person_id=p.id
  cross join lateral (
    select coalesce(array_agg(g.id order by g.name,g.id),'{}') ids,
      coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',true) order by g.name,g.id),'[]') items
    from family_private.sharing_groups g join family_private.sharing_group_display_people d
      on d.group_id=g.id and d.person_id=p.id
    where g.family_id=p.family_id
  ) subject_groups
  where p.id=input_person and family_private.can_manage_person_timeline(p.id);
$$;

create function public.set_family_person_bookshelf_area(input_person uuid,input_scope text,input_groups uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid;
begin
  select p.family_id into tree from public.persons p where p.id=input_person
    and family_private.can_manage_person_timeline(p.id) for update;
  if not found or input_scope is null or input_scope not in ('private','group','tree')
    or (input_scope='group')<>(coalesce(cardinality(input_groups),0)>0)
    or exists(select from unnest(input_groups) selected(id) where not exists(
      select from family_private.sharing_groups g join family_private.sharing_group_display_people d
        on d.group_id=g.id and d.person_id=input_person
      where g.id=selected.id and g.family_id=tree
    )) then raise insufficient_privilege; end if;
  insert into family_private.person_bookshelf_scopes(person_id,scope,group_ids)
    values(input_person,input_scope,coalesce(input_groups,'{}'))
    on conflict(person_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

create or replace function public.completed_family_bookshelf_can_read(input_publication uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.voice_publications v
    join public.book_projects p on p.id=v.book_project_id
    join family_private.completed_bookshelf_scopes s on s.publication_id=v.id
    left join family_private.person_bookshelf_scopes area on area.person_id=p.subject_person_id
    where v.id=input_publication and v.status='published'
      and family_private.record_shelf_person(p.family_id,p.subject_person_id)
      and family_private.family_record_scope_allows(p.family_id,s.scope,s.group_ids)
      and (area.person_id is null or family_private.family_record_scope_allows(p.family_id,area.scope,area.group_ids))
  );
$$;

revoke all on function public.family_person_bookshelf_area(uuid),public.set_family_person_bookshelf_area(uuid,text,uuid[])
  from public,anon,authenticated;
grant execute on function public.family_person_bookshelf_area(uuid),public.set_family_person_bookshelf_area(uuid,text,uuid[])
  to authenticated;

commit;
