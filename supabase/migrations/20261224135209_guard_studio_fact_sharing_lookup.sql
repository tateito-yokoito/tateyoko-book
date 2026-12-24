begin;

create or replace function public.family_collaborative_fact_scope(input_fact uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('scope',coalesce(a.scope,'private'),
    'group_ids',array(select ag.group_id from family_private.record_audience_groups ag where ag.audience_id=a.id))
  from public.family_person_profile_facts f left join family_private.record_audiences a on a.fact_id=f.id
  where f.id=input_fact and f.created_by=auth.uid() and f.collaborative
    and family_private.record_shelf_person(f.family_id,f.person_id)
    and book_studio.fact_visible(f.studio_project);
$$;

commit;
