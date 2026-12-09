begin;

alter table family_private.record_asset_scopes
  add column is_override boolean not null default true;

create function public.family_person_record_sharing_settings(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'scope',coalesce(page.scope,'tree'),
    'group_ids',coalesce(page.group_ids,'{}'),
    'can_edit',public.family_ring_is_self(p.id) or (f.owner_user_id=auth.uid() and not exists (
      select from public.user_person_links l where l.person_id=p.id and l.role='self')),
    'groups',coalesce((
      select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'can_select',m.user_id is not null) order by g.name,g.id)
      from family_private.sharing_groups g
      left join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
      where g.family_id=p.family_id and (m.user_id is not null or g.id=any(page.group_ids))
    ),'[]'::jsonb)
  )
  from public.persons p
  join public.families f on f.id=p.family_id
  left join family_private.person_record_scopes page on page.person_id=p.id
  where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id);
$$;

create function public.family_record_asset_sharing_settings(input_asset uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('scope',coalesce(s.scope,'private'),'group_ids',coalesce(s.group_ids,'{}'),
    'is_override',coalesce(s.is_override,false))
  from public.family_record_assets a
  left join family_private.record_asset_scopes s on s.asset_id=a.id
  where a.id=input_asset and a.owner_user_id=auth.uid() and a.ready
    and family_private.record_shelf_member(a.family_id);
$$;

-- Contextual listing exposes an indicator, never the placement or group IDs.
create function public.family_record_shelf_for_person(
  input_person uuid,input_offset integer default 0
) returns table(id uuid,asset_type text,title text,caption text,event_year smallint,event_month smallint,
  event_day smallint,created_at timestamptz,can_edit boolean,individual_scope text)
language sql stable security definer set search_path='' as $$
  select a.id,a.asset_type,a.title,a.caption,a.event_year,a.event_month,a.event_day,a.created_at,a.owner_user_id=auth.uid(),
    case when s.is_override then s.scope end
  from family_private.read_family_record_context(input_person) a
  left join family_private.record_asset_scopes s on s.asset_id=a.id
  order by a.created_at desc,a.id
  limit 100 offset greatest(input_offset,0);
$$;

create function public.apply_family_record_shelf_scope(
  input_asset uuid,input_person uuid,input_scope text,input_groups uuid[],input_override boolean
) returns void language plpgsql security definer set search_path='' as $$
declare tree uuid; settings jsonb; groups uuid[];
begin
  select a.family_id into tree from public.family_record_assets a
  where a.id=input_asset and a.owner_user_id=auth.uid() and a.ready
    and family_private.record_shelf_member(a.family_id)
  for update;
  if not found or not family_private.record_shelf_person(tree,input_person) then
    raise exception 'この記録を変更できません' using errcode='42501';
  end if;

  groups := coalesce(input_groups,'{}');
  if input_override is true then
    perform family_private.family_record_check_scope(tree,input_scope,groups);
  else
    settings := public.family_person_record_sharing_settings(input_person);
    -- Accept the candidate only if it still matches the page's current scope.
    if settings->>'scope' is distinct from input_scope
       or not (array(select value::uuid from jsonb_array_elements_text(settings->'group_ids')) @> groups
       and groups @> array(select value::uuid from jsonb_array_elements_text(settings->'group_ids'))) then
      raise exception '登録元の共有設定が変わりました。確認してから保存してください' using errcode='40001';
    end if;
  end if;
  insert into family_private.record_asset_scopes(asset_id,scope,group_ids,is_override)
  values(input_asset,input_scope,groups,coalesce(input_override,false))
  on conflict(asset_id) do update set scope=excluded.scope,group_ids=excluded.group_ids,is_override=excluded.is_override;
end;
$$;

create function public.save_family_record_shelf_with_scope(
  input_records jsonb,input_people uuid[],input_person uuid
) returns void language plpgsql security invoker set search_path='' as $$
declare entry jsonb;
begin
  perform public.save_family_record_shelf(input_records,input_people);
  for entry in select value from jsonb_array_elements(input_records) where value ? 'sharing' loop
    perform public.apply_family_record_shelf_scope(
      (entry->>'id')::uuid,input_person,entry->'sharing'->>'scope',
      array(select value::uuid from jsonb_array_elements_text(coalesce(entry->'sharing'->'groupIds','[]'))),
      (entry->'sharing'->>'individual')::boolean
    );
  end loop;
end;
$$;

revoke all on function public.family_person_record_sharing_settings(uuid),
 public.family_record_asset_sharing_settings(uuid), public.family_record_shelf_for_person(uuid,integer),
 public.apply_family_record_shelf_scope(uuid,uuid,text,uuid[],boolean), public.save_family_record_shelf_with_scope(jsonb,uuid[],uuid)
 from public,anon,authenticated;
grant execute on function public.family_person_record_sharing_settings(uuid),
 public.family_record_asset_sharing_settings(uuid),public.family_record_shelf_for_person(uuid,integer),
 public.apply_family_record_shelf_scope(uuid,uuid,text,uuid[],boolean),public.save_family_record_shelf_with_scope(jsonb,uuid[],uuid)
 to authenticated;

commit;
