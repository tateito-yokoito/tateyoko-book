begin;

create table family_private.completed_bookshelf_scopes (
  publication_id uuid primary key references public.voice_publications(id) on delete cascade,
  scope text not null check (scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}',
  check ((scope='group')=(cardinality(group_ids)>0))
);
alter table family_private.completed_bookshelf_scopes enable row level security;
revoke all on family_private.completed_bookshelf_scopes from public,anon,authenticated;

create function family_private.can_set_completed_bookshelf_scope(input_project uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select from public.book_projects p where p.id=input_project
      and family_private.record_shelf_person(p.family_id,p.subject_person_id)
      and (public.family_ring_is_self(p.subject_person_id) or public.family_subject(p.id,auth.uid())
        or (p.owner_user_id=auth.uid() and not exists(
          select from public.user_person_links l where l.person_id=p.subject_person_id and l.role='self'
        ))
        or exists (
          select from public.project_supporters s where s.book_project_id=p.id and s.supporter_user_id=auth.uid()
            and s.status='active' and s.can_change_sharing
            and (not public.family_managed(p.id) or public.family_production_supporter(p.id,auth.uid()))
        ))
  );
$$;

create function public.completed_family_bookshelf_scope(input_publication uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'configured',s.publication_id is not null,
    'scope',coalesce(s.scope,case when cardinality(subject_groups.ids)>0 then 'group' else 'private' end),
    'group_ids',coalesce(s.group_ids,subject_groups.ids),
    'groups',subject_groups.items
  )
  from public.voice_publications v join public.book_projects p on p.id=v.book_project_id
  left join family_private.completed_bookshelf_scopes s on s.publication_id=v.id
  cross join lateral (
    select coalesce(array_agg(g.id order by g.name,g.id),'{}') ids,
      coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',true) order by g.name,g.id),'[]') items
    from family_private.sharing_groups g join family_private.sharing_group_display_people d
      on d.group_id=g.id and d.person_id=p.subject_person_id
    where g.family_id=p.family_id
  ) subject_groups
  where v.id=input_publication and v.status='published' and family_private.can_set_completed_bookshelf_scope(p.id);
$$;

create function public.set_completed_family_bookshelf_scope(
  input_publication uuid,input_scope text,input_groups uuid[]
) returns void language plpgsql security definer set search_path='' as $$
declare subject uuid; tree uuid;
begin
  select p.subject_person_id,p.family_id into subject,tree
  from public.voice_publications v join public.book_projects p on p.id=v.book_project_id
  where v.id=input_publication and v.status='published' and family_private.can_set_completed_bookshelf_scope(p.id)
  for update of v;
  if not found or input_scope is null or input_scope not in ('private','group','tree')
    or (input_scope='group')<>(coalesce(cardinality(input_groups),0)>0)
    or exists(select from unnest(input_groups) selected(id) where not exists (
      select from family_private.sharing_groups g join family_private.sharing_group_display_people d
        on d.group_id=g.id and d.person_id=subject
      where g.id=selected.id and g.family_id=tree
    )) then raise insufficient_privilege; end if;
  insert into family_private.completed_bookshelf_scopes(publication_id,scope,group_ids)
  values(input_publication,input_scope,coalesce(input_groups,'{}'))
  on conflict(publication_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

create function public.completed_family_bookshelf_can_read(input_publication uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.voice_publications v
    join public.book_projects p on p.id=v.book_project_id
    join family_private.completed_bookshelf_scopes s on s.publication_id=v.id
    where v.id=input_publication and v.status='published'
      and family_private.record_shelf_person(p.family_id,p.subject_person_id)
      and family_private.family_record_scope_allows(p.family_id,s.scope,s.group_ids)
  );
$$;

-- A UUID used by the authenticated shelf does not reveal the separate
-- public link used for a printed QR code or passcode-protected direct access.
create function public.list_contextual_family_place_person_books(input_person_id uuid)
returns table (
  publication_id uuid,public_id text,book_project_id uuid,title text,subtitle text,subject_name text,
  published_at timestamptz,access_mode text,relationship text,can_set_family_scope boolean
)
language sql stable security definer set search_path='' as $$
  with original as (
    select b.*,family_private.can_set_completed_bookshelf_scope(b.book_project_id) as can_set_family_scope
    from public.list_family_place_person_books(input_person_id) b
  )
  select * from original
  union all
  select v.id,'family-shelf-'||v.id::text,p.id,v.book_title,v.book_subtitle,v.subject_name,
    v.published_at,v.access_mode,'family_group',false
  from public.voice_publications v join public.book_projects p on p.id=v.book_project_id
  where p.subject_person_id=input_person_id and v.status='published'
    and public.completed_family_bookshelf_can_read(v.id)
    and not exists(select from original b where b.publication_id=v.id);
$$;

revoke all on function family_private.can_set_completed_bookshelf_scope(uuid),
  public.completed_family_bookshelf_scope(uuid),public.set_completed_family_bookshelf_scope(uuid,text,uuid[]),
  public.completed_family_bookshelf_can_read(uuid),public.list_contextual_family_place_person_books(uuid)
  from public,anon,authenticated;
grant execute on function public.completed_family_bookshelf_scope(uuid),
  public.set_completed_family_bookshelf_scope(uuid,text,uuid[]),public.completed_family_bookshelf_can_read(uuid),
  public.list_contextual_family_place_person_books(uuid) to authenticated;

commit;
