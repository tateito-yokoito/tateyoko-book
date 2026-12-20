begin;

create function family_private.submit_family_record_timeline_targets(
  input_person uuid,input_targets jsonb,input_event jsonb,input_assets uuid[]
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  source public.persons;
  destination public.persons;
  item record;
  asset uuid;
  legacy_people uuid[] := '{}';
  legacy_person uuid;
  legacy_id uuid;
  fact uuid;
  defaults jsonb;
  scope text;
  groups uuid[];
  outcome jsonb := '{}';
begin
  if auth.uid() is null or not public.family_place_access_allowed()
    or jsonb_typeof(input_targets) is distinct from 'array'
    or coalesce(cardinality(input_assets),0) not between 1 and 10
    or array_position(input_assets,null) is not null then raise insufficient_privilege; end if;
  if jsonb_array_length(input_targets) not between 1 and 100
    or (select count(distinct person_id) from jsonb_to_recordset(input_targets) t(person_id uuid,id uuid))
         <> jsonb_array_length(input_targets)
    or (select count(distinct id) from jsonb_to_recordset(input_targets) t(person_id uuid,id uuid))
         <> jsonb_array_length(input_targets)
    or length(btrim(coalesce(input_event->>'label',''))) not between 1 and 120
    or nullif(input_event->>'year','') is null then raise invalid_parameter_value; end if;
  select * into strict source from public.persons where id=input_person;
  if not family_private.record_shelf_person(source.family_id,source.id) then raise insufficient_privilege; end if;

  -- Keep the source records stable while preparing all selected timelines.
  perform 1 from public.family_record_assets a where a.id=any(input_assets) order by a.id for update;
  foreach asset in array input_assets loop
    if not exists(select from family_private.read_family_record_context(input_person,asset) r
      where r.id is not null and r.removed_at is null) then raise insufficient_privilege; end if;
  end loop;

  for item in
    select value, ordinality from jsonb_array_elements(input_targets) with ordinality
    order by ((value->>'person_id')::uuid=input_person) desc, ordinality
  loop
    select * into strict destination from public.persons
      where id=(item.value->>'person_id')::uuid and family_id=source.family_id;
    if not family_private.record_shelf_person(source.family_id,destination.id) or exists(
      select from unnest(input_assets) a(id)
      where not exists(select from public.family_record_people related
        where related.record_id=a.id and related.person_id=destination.id)
      or not exists(select from family_private.read_family_record_context(destination.id,a.id) r
        where r.id is not null and r.removed_at is null)
    ) then raise insufficient_privilege; end if;
    if family_private.timeline_uses_publication(destination) then
      outcome:=outcome||jsonb_build_object(destination.id,public.submit_family_timeline_publication(
        destination.id,(item.value->>'id')::uuid,
        jsonb_build_object('label',input_event->>'label','detail',input_event->>'detail',
          'year',input_event->>'year','month',input_event->>'month','day',input_event->>'day'),
        input_assets));
    else
      legacy_people:=array_append(legacy_people,destination.id);
      if legacy_person is null then
        legacy_person:=destination.id;
        legacy_id:=(item.value->>'id')::uuid;
      end if;
    end if;
  end loop;

  if legacy_person is not null then
    if exists(select from unnest(input_assets) a(id)
      where not exists(select from public.family_record_assets r where r.id=a.id
        and r.owner_user_id=auth.uid() and r.family_id=source.family_id and r.ready and r.removed_at is null))
    then raise insufficient_privilege; end if;
    if legacy_person=input_person and jsonb_typeof(input_event->'audience')='object' then
      scope:=input_event->'audience'->>'scope';
      groups:=array(select value::uuid from jsonb_array_elements_text(
        coalesce(input_event->'audience'->'groupIds','[]'::jsonb)));
    else
      defaults:=public.family_person_timeline_area(legacy_person);
      scope:=defaults->>'scope';
      groups:=array(select (chosen->>'id')::uuid from jsonb_array_elements(defaults->'groups') chosen
        where (chosen->>'can_select')::boolean and (defaults->'group_ids') ? (chosen->>'id'));
    end if;
    -- Keep the single existing event link for legacy timelines. Only the
    -- checked people are related to this event, independently of the record.
    fact:=family_private.save_family_event(legacy_person,legacy_id,'other',input_event->>'label',
      (input_event->>'year')::integer,(input_event->>'month')::smallint,(input_event->>'day')::smallint,
      input_event->>'detail',scope,groups,legacy_people,true);
    insert into family_private.record_events(record_id,fact_id)
      select distinct a.id,fact from unnest(input_assets) a(id)
      on conflict(record_id) do update set fact_id=excluded.fact_id;
    foreach asset in array legacy_people loop outcome:=outcome||jsonb_build_object(asset,'published'); end loop;
  end if;
  return outcome;
end;
$$;

create function public.submit_family_record_timeline_targets(
  input_person uuid,input_targets jsonb,input_event jsonb,input_assets uuid[]
) returns jsonb language sql security invoker set search_path=''
begin atomic
  select family_private.submit_family_record_timeline_targets(input_person,input_targets,input_event,input_assets);
end;

revoke all on function family_private.submit_family_record_timeline_targets(uuid,jsonb,jsonb,uuid[]),
  public.submit_family_record_timeline_targets(uuid,jsonb,jsonb,uuid[]) from public,anon,authenticated;
grant execute on function family_private.submit_family_record_timeline_targets(uuid,jsonb,jsonb,uuid[]),
  public.submit_family_record_timeline_targets(uuid,jsonb,jsonb,uuid[]) to authenticated;

commit;
