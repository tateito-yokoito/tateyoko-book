begin;

alter table public.family_person_profile_facts drop constraint family_person_profile_facts_fact_type_check,
  add constraint family_person_profile_facts_fact_type_check
  check (fact_type in ('birth','death','education','employment','marriage','residence','other')) not valid;
alter table public.family_person_profile_facts validate constraint family_person_profile_facts_fact_type_check;

create table family_private.timeline_fact_people (
  fact_id uuid not null references public.family_person_profile_facts(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key(fact_id,person_id)
);
create index timeline_fact_people_by_person on family_private.timeline_fact_people(person_id,fact_id);
alter table family_private.timeline_fact_people enable row level security;
revoke all on family_private.timeline_fact_people from public,anon,authenticated;

-- The existing save function remains the authority for authorship and audience.
-- A separate transactional entry point keeps the previously deployed client compatible.
create function public.save_family_timeline_with_people(
  input_person uuid, input_fact uuid, input_kind text, input_label text, input_year integer,
  input_month smallint, input_day smallint, input_detail text, input_scope text,
  input_groups uuid[], input_people uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare tree uuid; saved uuid;
begin
  select p.family_id into tree from public.persons p where p.id=input_person;
  if auth.uid() is null or tree is null
    or coalesce(cardinality(input_people),0)>100
    or exists(select 1 from unnest(input_people) id where id is null
      or not family_private.record_shelf_person(tree,id)) then raise insufficient_privilege; end if;
  saved:=public.save_family_collaborative_fact(input_person,input_fact,input_kind,input_label,input_year,
    input_month,input_day,input_detail,input_scope,input_groups);
  if not exists(select from public.family_person_profile_facts f
    where f.id=saved and f.collaborative and f.removed_at is null) then raise insufficient_privilege; end if;
  delete from family_private.timeline_fact_people where fact_id=saved
    and not (person_id=any(coalesce(input_people,'{}'::uuid[])));
  insert into family_private.timeline_fact_people(fact_id,person_id)
    select saved,id from unnest(input_people) id where id<>input_person on conflict do nothing;
  return saved;
end;
$$;

create function public.list_family_timeline_with_people(input_person uuid)
returns setof jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(f)||jsonb_build_object('related_person_ids',array(
    select linked.person_id from family_private.timeline_fact_people linked
    where linked.fact_id=f.id and family_private.record_shelf_person(f.family_id,linked.person_id)
      and (f.created_by=auth.uid() or family_private.family_person_timeline_area_allows(f.family_id,linked.person_id))
    order by linked.person_id
  ))
  from public.family_person_profile_facts f
  join public.persons target on target.id=input_person and target.family_id=f.family_id
  where f.collaborative and f.removed_at is null
    and family_private.record_shelf_person(f.family_id,input_person)
    and family_private.record_shelf_person(f.family_id,f.person_id)
    and (f.person_id=input_person or exists(
      select from family_private.timeline_fact_people linked where linked.fact_id=f.id and linked.person_id=input_person))
    and (f.created_by=auth.uid() or (family_private.family_person_timeline_area_allows(f.family_id,input_person)
      and public.family_shared_record_visible('fact',f.id)))
  order by f.event_year,f.event_month,f.event_day,f.id;
$$;

create function family_private.finish_profile_photo_record(input_person uuid,input_record uuid)
returns void language plpgsql security definer set search_path='' as $$
declare tree uuid;
begin
  if input_record is null then return; end if;
  select p.family_id into tree from public.persons p where p.id=input_person;
  if auth.uid() is null or tree is null or not exists(
    select 1 from public.family_record_assets a where a.id=input_record and a.family_id=tree
      and a.owner_user_id=auth.uid() and a.asset_type='photo' and not a.ready and a.removed_at is null
    for update) then raise insufficient_privilege; end if;
  perform public.save_family_record_shelf_with_scope(
    jsonb_build_array(jsonb_build_object('id',input_record,'title','プロフィール写真',
      'sharing',jsonb_build_object('scope','private','groupIds','[]'::jsonb,'individual',true))),
    array[input_person],input_person);
end;
$$;

create function public.commit_family_profile_with_photo_record(
  input_person uuid,input_revision uuid,input_portrait jsonb,input_record uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if input_portrait is null or input_record is null then raise insufficient_privilege; end if;
  result:=public.commit_family_profile_draft(input_person,input_revision,input_portrait);
  perform family_private.finish_profile_photo_record(input_person,input_record);
  return result;
end;
$$;

-- This entry point is used by the existing add-person flow before there is a profile draft.
create function public.save_new_family_person_portrait(
  input_person uuid,input_portrait text,input_source text,input_record uuid
) returns void language plpgsql security definer set search_path='' as $$
declare path text;
begin
  if input_record is null or auth.uid() is null or not exists(select from public.persons p
    join public.families f on f.id=p.family_id where p.id=input_person and f.owner_user_id=auth.uid()
      and public.family_tree_person_visible(p.id) for update of p) then raise insufficient_privilege; end if;
  if not coalesce((public.family_profile_editor(input_person)->>'manage')::boolean,false) then
    raise insufficient_privilege;
  end if;
  foreach path in array array[input_portrait,input_source] loop
    if not exists(select from storage.objects o where o.bucket_id='family-person-portraits' and o.name=path
      and split_part(o.name,'/',1)=auth.uid()::text and split_part(o.name,'/',2)=input_person::text) then
      raise insufficient_privilege;
    end if;
  end loop;
  update public.persons set portrait_storage_path=input_portrait,portrait_source_storage_path=input_source where id=input_person;
  perform family_private.finish_profile_photo_record(input_person,input_record);
end;
$$;

revoke all on function family_private.finish_profile_photo_record(uuid,uuid),
  public.commit_family_profile_with_photo_record(uuid,uuid,jsonb,uuid),
  public.save_new_family_person_portrait(uuid,text,text,uuid),
  public.save_family_timeline_with_people(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[]),
  public.list_family_timeline_with_people(uuid) from public,anon,authenticated;
grant execute on function public.commit_family_profile_with_photo_record(uuid,uuid,jsonb,uuid),
  public.save_new_family_person_portrait(uuid,text,text,uuid),
  public.save_family_timeline_with_people(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[]),
  public.list_family_timeline_with_people(uuid) to authenticated;

commit;
