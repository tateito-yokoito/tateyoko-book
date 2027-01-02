begin;

-- The picker includes masked people but never withdrawn people. Authorize once
-- per household, without constructing a profile or expanding the BOOK history.
create or replace function public.list_family_household_picker_registered_people()
returns table(id uuid,name text,can_manage boolean,self_name text,
  registered_person_count bigint,is_hidden boolean,invited_participant_count bigint)
language sql stable security definer set search_path=''
as $$
  select h.id,h.name,h.can_manage,h.self_name,
    (select count(*) from public.persons p where p.family_id=h.id
      and family_private.tree_member(h.id,(select auth.uid()))
      and not exists (select from family_private.person_dispositions d where d.person_id=p.id)),
    h.is_hidden,family_private.household_invited_participant_count(h.id)
  from public.list_family_household_picker() h;
$$;

-- Internal only. Never expose the raw composite; both projections mask it below.
create function family_private.tree_profile_access(input_family uuid)
returns table(profile public.persons, owner_id uuid, manager boolean, unified boolean, allowed boolean)
language sql stable security definer set search_path='' as $$
  with household as materialized (
    select f.id,f.owner_user_id,(select auth.uid()) actor from public.families f
    where f.id=input_family and family_private.tree_member(input_family,(select auth.uid()))
  ), rights as materialized (
    select p as profile,h.owner_user_id,
      -- Same rule as profile_manager: self, or owner of an unclaimed profile.
      (exists(select from public.user_person_links l where l.person_id=p.id and l.role='self' and l.user_id=h.actor)
       or (h.owner_user_id=h.actor and not exists(
          select from public.user_person_links l where l.person_id=p.id and l.role='self'))) as manager,
      b.person_id is not null as unified,a as audience
    from household h join public.persons p on p.family_id=h.id
    left join family_private.record_audiences a on a.profile_id=p.id
    left join family_private.basic_profile_sharing b on b.person_id=p.id
    where not exists(select from family_private.person_dispositions d where d.person_id=p.id)
  )
  select r.profile,r.owner_user_id,r.manager,r.unified,
    case when r.manager then true when (r.audience).id is null then r.unified
      else coalesce(family_private.audience_allows(r.audience),false) end
  from rights r;
$$;
revoke all on function family_private.tree_profile_access(uuid) from public,anon,authenticated;

create function public.family_home_roster(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',p.id,'family_id',p.family_id,'created_at',p.created_at) ||
    case when s.unified and not s.allowed
      then jsonb_build_object('display_name','非公開の人物','profile_hidden',true)
      else jsonb_build_object('display_name',p.display_name,'profile_hidden',false,
        'gender',p.gender,'birth_year',p.birth_year,'death_year',p.death_year,
        'is_deceased',p.is_deceased,'portrait_storage_path',p.portrait_storage_path) end
  from family_private.tree_profile_access(input_family) s
  cross join lateral (select (s.profile).*) p
  order by p.created_at,p.id;
$$;
revoke all on function public.family_home_roster(uuid) from public,anon;
grant execute on function public.family_home_roster(uuid) to authenticated;

create or replace function family_private.home_active_people(input_family uuid)
returns table(person_id uuid,name text,added_at timestamptz,author_id uuid)
language sql stable security definer set search_path='' as $$
  select p.id,case when s.unified and not s.allowed then '非公開の人物' else p.display_name end,
    coalesce(c.registered_at,p.created_at),c.registered_by
  from family_private.tree_profile_access(input_family) s
  cross join lateral (select (s.profile).*) p
  left join family_private.tree_contributors c on c.person_id=p.id
  where (select family_private.record_shelf_member(input_family)) and (select public.family_place_access_allowed());
$$;

create or replace function family_private.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'family_id',p.family_id,'display_name',case when sharing.unified and not sharing.allowed then '非公開の人物' else p.display_name end,
    'created_at',p.created_at,'profile_hidden',sharing.unified and not sharing.allowed,
    'profile_read_only',case when public.family_person_managed(p.id) then not public.family_person_creator(p.id) else false end,
    'book_in_production',exists (
      select 1 from public.book_projects b
      where b.family_id=p.family_id and b.subject_person_id=p.id and b.project_type='koebook'
        and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy')
        and not exists (select 1 from public.book_work_manifests w
          where w.book_project_id=b.id and w.confirmed_at is not null)
        and not exists (select 1 from public.voice_publications v
          where v.book_project_id=b.id and v.status='published')
    ))
    || case when not sharing.unified or sharing.allowed then jsonb_build_object(
      'given_name',p.given_name,'family_name',p.family_name,
      'birth_year',p.birth_year,'death_year',p.death_year,'is_deceased',p.is_deceased,
      'portrait_storage_path',p.portrait_storage_path,'gender',p.gender)
    else '{}'::jsonb end
    || case when sharing.allowed then jsonb_build_object(
      'birth_month',p.birth_month,'birth_day',p.birth_day,'birth_time',p.birth_time,
      'death_month',p.death_month,'death_day',p.death_day,'notes',p.notes,
      'birth_historical_date',p.birth_historical_date,'death_historical_date',p.death_historical_date,
      'family_name_kana',p.family_name_kana,'given_name_kana',p.given_name_kana,
      'maiden_name',p.maiden_name,'maiden_name_kana',p.maiden_name_kana)
    else '{}'::jsonb end
    || case when sharing.manager or (not sharing.unified and sharing.owner_id=(select auth.uid()))
      then jsonb_build_object('portrait_source_storage_path',p.portrait_source_storage_path)
      else '{}'::jsonb end
  from family_private.tree_profile_access(input_family) sharing
  cross join lateral (select (sharing.profile).*) p
  order by p.created_at,p.id;
$$;
-- Avoid an authorization/context scan for every person without any records.
-- The original visibility function remains authoritative for every candidate.
create or replace function family_private.home_memory_rows(input_family uuid)
returns table(entity_id uuid,person_id uuid,title text,created_at timestamptz,owner_id uuid)
language sql stable security definer set search_path='' as $$
  with candidates as materialized (
    select p.person_id from family_private.home_active_people(input_family) p
    where exists (select from public.family_record_people link
      join public.family_record_assets asset on asset.id=link.record_id
      where link.person_id=p.person_id and asset.family_id=input_family
        and asset.ready and asset.removed_at is null)
  )
  select distinct on (a.id) a.id,p.person_id,nullif(a.title,''),a.created_at,a.owner_user_id
  from candidates p cross join lateral family_private.read_family_record_context(p.person_id) a
  where a.family_id=input_family and a.ready and a.removed_at is null
  order by a.id,(a.timeline_person_id=p.person_id) desc nulls last,p.person_id;
$$;
commit;
