begin;

alter table public.family_person_profile_facts add column collaborative boolean not null default false;

-- Existing events retain their former policies. For newly registered events,
-- permission to read a tree is independent from permission to read an event.
create policy family_collaborative_fact_read_guard on public.family_person_profile_facts as restrictive
  for select to authenticated using(not collaborative or created_by=auth.uid()
    or public.family_shared_record_visible('fact',id));
create policy family_collaborative_fact_creator_read on public.family_person_profile_facts for select to authenticated
  using(collaborative and created_by=auth.uid() and family_private.record_shelf_member(family_id));
create policy family_collaborative_fact_update_guard on public.family_person_profile_facts as restrictive
  for update to authenticated using(not collaborative or created_by=auth.uid())
  with check(not collaborative or created_by=auth.uid());
create policy family_collaborative_fact_delete_guard on public.family_person_profile_facts as restrictive
  for delete to authenticated using(not collaborative or created_by=auth.uid());

create function public.save_family_collaborative_fact(input_person uuid,input_fact uuid,input_kind text,
  input_label text,input_year integer,input_month smallint,input_day smallint,input_detail text,
  input_scope text,input_groups uuid[] default '{}')
returns uuid language plpgsql security definer set search_path='' as $$
declare tree uuid; previous public.family_person_profile_facts;
begin
  select p.family_id into tree from public.persons p
    where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id);
  if not found then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('family-collaborative-fact:'||input_fact::text,0));
  select f.* into previous from public.family_person_profile_facts f where f.id=input_fact for update;
  if found then
    if previous.created_by is distinct from auth.uid() or previous.person_id is distinct from input_person
      or previous.family_id is distinct from tree then raise insufficient_privilege; end if;
    update public.family_person_profile_facts f set fact_type=input_kind,label=btrim(input_label),
      event_year=input_year,event_month=input_month,event_day=input_day,detail=coalesce(input_detail,'')
      where f.id=input_fact;
    -- An ordinary edit to a legacy event keeps its prior audience.
    if not previous.collaborative then return input_fact; end if;
  else
    insert into public.family_person_profile_facts(id,family_id,person_id,created_by,fact_type,label,
      event_year,event_month,event_day,detail,collaborative)
    values(input_fact,tree,input_person,auth.uid(),input_kind,btrim(input_label),
      input_year,input_month,input_day,coalesce(input_detail,''),true);
  end if;
  perform family_private.write_collaborative_audience(tree,'fact',input_fact,input_scope,input_groups);
  return input_fact;
end;
$$;

create function public.family_collaborative_fact_scope(input_fact uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('scope',coalesce(a.scope,'private'),
    'group_ids',array(select ag.group_id from family_private.record_audience_groups ag where ag.audience_id=a.id))
  from public.family_person_profile_facts f left join family_private.record_audiences a on a.fact_id=f.id
  where f.id=input_fact and f.created_by=auth.uid() and f.collaborative
    and family_private.record_shelf_person(f.family_id,f.person_id);
$$;

revoke all on function public.save_family_collaborative_fact(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[]),
 public.family_collaborative_fact_scope(uuid) from public,anon,authenticated;
grant execute on function public.save_family_collaborative_fact(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[]),
 public.family_collaborative_fact_scope(uuid) to authenticated;

commit;
