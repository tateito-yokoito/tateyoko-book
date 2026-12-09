begin;

create or replace function public.family_person_record_sharing_settings(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'scope',coalesce(page.scope,'tree'),
    'group_ids',coalesce(page.group_ids,'{}'),
    'can_edit',public.family_ring_is_self(p.id) or (f.owner_user_id=auth.uid() and not exists (
      select from public.user_person_links l where l.person_id=p.id and l.role='self')),
    'groups',coalesce((
      select jsonb_agg(jsonb_build_object('id',g.id,'name',case when m.user_id is not null then g.name else '指定の家族グループ' end,'can_select',m.user_id is not null) order by (m.user_id is null),case when m.user_id is not null then g.name end,g.id)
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

create or replace function public.apply_family_record_shelf_scope(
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
  on conflict(asset_id) do update set scope=excluded.scope,group_ids=excluded.group_ids,is_override=excluded.is_override
  where excluded.is_override;
end;
$$;

commit;
