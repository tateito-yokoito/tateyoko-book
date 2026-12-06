begin;

-- NULL/missing asset settings retain the former owner-only behaviour.
create table family_private.record_asset_scopes (
  asset_id uuid primary key references public.family_record_assets(id) on delete cascade,
  scope text not null check (scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}',
  check ((scope = 'group') = (cardinality(group_ids) > 0))
);

create table family_private.person_record_scopes (
  person_id uuid primary key references public.persons(id) on delete cascade,
  scope text not null check (scope in ('private','group','tree')),
  group_ids uuid[] not null default '{}',
  check ((scope = 'group') = (cardinality(group_ids) > 0))
);

alter table family_private.record_asset_scopes enable row level security;
alter table family_private.person_record_scopes enable row level security;
revoke all on family_private.record_asset_scopes,family_private.person_record_scopes from public,anon,authenticated;

create function family_private.family_record_scope_allows(
  input_family uuid,input_scope text,input_groups uuid[]
) returns boolean language sql stable set search_path='' as $$
  select input_scope = 'tree' or (input_scope = 'group' and exists (
    select 1 from family_private.sharing_group_members m
    join family_private.sharing_groups g on g.id=m.group_id and g.family_id=input_family
    where m.user_id=auth.uid() and g.id=any(input_groups)
  ));
$$;

create function family_private.family_record_check_scope(
  input_family uuid,input_scope text,input_groups uuid[]
) returns void language plpgsql stable set search_path='' as $$
begin
  if input_scope is null or input_scope not in ('private','group','tree')
    or (input_scope='group') <> (coalesce(cardinality(input_groups),0)>0)
    or exists (
      select 1 from unnest(input_groups) as chosen(id) where not exists (
        select 1 from family_private.sharing_groups g
        join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
        where g.id=chosen.id and g.family_id=input_family
      )
    ) then
    raise exception '共有範囲を確認してください' using errcode='42501';
  end if;
end;
$$;

create function public.set_family_record_asset_scope(
  input_asset uuid,input_scope text,input_groups uuid[] default '{}'
) returns void language plpgsql security definer set search_path='' as $$
declare tree uuid;
begin
  select a.family_id into tree from public.family_record_assets a
  where a.id=input_asset and a.owner_user_id=auth.uid() and a.ready
    and family_private.record_shelf_member(a.family_id)
  for update;
  if not found then
    raise exception 'この記録を変更できません' using errcode='42501';
  end if;
  perform family_private.family_record_check_scope(tree,input_scope,input_groups);
  insert into family_private.record_asset_scopes(asset_id,scope,group_ids)
  values(input_asset,input_scope,coalesce(input_groups,'{}'))
  on conflict(asset_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

create function public.set_family_person_record_scope(
  input_person uuid,input_scope text,input_groups uuid[] default '{}'
) returns void language plpgsql security definer set search_path='' as $$
declare tree uuid;
begin
  select p.family_id into tree from public.persons p join public.families f on f.id=p.family_id
  where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id)
    and (public.family_ring_is_self(p.id) or (
      f.owner_user_id=auth.uid() and not exists(
        select 1 from public.user_person_links l where l.person_id=p.id and l.role='self'
      )
    ))
  for update of p;
  if not found then
    raise exception 'この人物ページの共有範囲を変更できません' using errcode='42501';
  end if;
  perform family_private.family_record_check_scope(tree,input_scope,input_groups);
  insert into family_private.person_record_scopes(person_id,scope,group_ids)
  values(input_person,input_scope,coalesce(input_groups,'{}'))
  on conflict(person_id) do update set scope=excluded.scope,group_ids=excluded.group_ids;
end;
$$;

-- This query only traverses the requested person. It intentionally does not
-- aggregate, count or return an asset's other associations.
create function family_private.read_family_record_context(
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
      family_private.family_record_scope_allows(a.family_id,coalesce(aset.scope,'private'),aset.group_ids))
    and (public.family_ring_is_self(p.id) or
      family_private.family_record_scope_allows(p.family_id,coalesce(page.scope,'tree'),page.group_ids));
$$;

create function public.list_family_person_record_context(
  input_person uuid
) returns table(id uuid,asset_type text,title text,caption text,event_year smallint,
  event_month smallint,event_day smallint,created_at timestamptz,can_edit boolean)
language sql stable security definer set search_path='' as $$
  select a.id,a.asset_type,a.title,a.caption,a.event_year,a.event_month,a.event_day,a.created_at,a.owner_user_id=auth.uid()
  from family_private.read_family_record_context(input_person) a
  order by a.created_at desc,a.id;
$$;

-- Delivery clients call this with the viewer's JWT for every fetch. No direct
-- client read/sign/update policy for the private bucket is widened.
create function public.resolve_family_record_context(input_person uuid,input_asset uuid)
returns table(bucket text,path text) language sql stable security definer set search_path='' as $$
  select 'family-record-media',o.name
  from family_private.read_family_record_context(input_person,input_asset) a
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,a.adjustment_id)
  where input_asset is not null;
$$;

revoke all on function family_private.family_record_scope_allows(uuid,text,uuid[]),
 family_private.family_record_check_scope(uuid,text,uuid[]),family_private.read_family_record_context(uuid,uuid)
 from public,anon,authenticated;
revoke all on function public.set_family_record_asset_scope(uuid,text,uuid[]),
 public.set_family_person_record_scope(uuid,text,uuid[]),public.list_family_person_record_context(uuid),
 public.resolve_family_record_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_family_record_asset_scope(uuid,text,uuid[]),
 public.set_family_person_record_scope(uuid,text,uuid[]),public.list_family_person_record_context(uuid),
 public.resolve_family_record_context(uuid,uuid) to authenticated;

commit;
