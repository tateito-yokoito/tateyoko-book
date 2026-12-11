begin;

-- The tree projection is available to accepted family members. The separate
-- family_tree_person_visible guard also protects writes and stays narrower.
create or replace function family_private.read_family_tree_people(input_family uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'family_id',p.family_id,'display_name',p.display_name,
    'given_name',p.given_name,'family_name',p.family_name,
    'birth_year',p.birth_year,'death_year',p.death_year,'is_deceased',p.is_deceased,
    'portrait_storage_path',p.portrait_storage_path,'gender',p.gender,'created_at',p.created_at,
    'profile_read_only',public.family_person_managed(p.id) and not public.family_person_creator(p.id),
    'book_in_production',exists (
      select 1 from public.book_projects b
      where b.family_id=p.family_id and b.subject_person_id=p.id and b.project_type='koebook'
        and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy')
        and not exists (select 1 from public.book_work_manifests w
          where w.book_project_id=b.id and w.confirmed_at is not null)
        and not exists (select 1 from public.voice_publications v
          where v.book_project_id=b.id and v.status='published')
    ))
    || case when public.family_ring_is_self(p.id) or (f.owner_user_id=auth.uid()
      and not exists (select 1 from public.user_person_links l where l.person_id=p.id and l.role='self'))
      or family_private.audience_allows(a) then jsonb_build_object(
      'birth_month',p.birth_month,'birth_day',p.birth_day,'birth_time',p.birth_time,
      'death_month',p.death_month,'death_day',p.death_day,'notes',p.notes,
      'family_name_kana',p.family_name_kana,'given_name_kana',p.given_name_kana,
      'maiden_name',p.maiden_name,'maiden_name_kana',p.maiden_name_kana)
    else '{}'::jsonb end
    || case when f.owner_user_id=auth.uid()
      then jsonb_build_object('portrait_source_storage_path',p.portrait_source_storage_path)
      else '{}'::jsonb end
  from public.persons p join public.families f on f.id=p.family_id
  left join family_private.record_audiences a on a.profile_id=p.id
  where p.family_id=input_family and family_private.tree_member(input_family,auth.uid())
  order by p.created_at,p.id;
$$;

create or replace function public.list_family_home_groups(input_family uuid)
returns table(id uuid,name text,is_initial boolean,is_admin boolean,person_ids uuid[])
language sql stable security definer set search_path='' as $$
  select g.id,g.name,g.is_initial,m.is_admin,array(
    select p.person_id
    from family_private.sharing_group_display_people p
    join public.persons person on person.id=p.person_id and person.family_id=g.family_id
    where p.group_id=g.id
      and not exists (select 1 from family_private.person_dispositions d where d.person_id=person.id)
    order by p.person_id
  )
  from family_private.sharing_groups g
  join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
  where g.family_id=input_family and family_private.tree_member(input_family,auth.uid())
    and public.family_place_access_allowed()
  order by g.is_initial desc,g.created_at,g.id;
$$;

commit;
