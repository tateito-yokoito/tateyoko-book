begin;

create table if not exists family_private.record_timeline_attachments (
  fact_id uuid not null references public.family_person_profile_facts(id) on delete cascade,
  record_id uuid not null references public.family_record_assets(id) on delete cascade,
  primary key (fact_id,record_id)
);
create index if not exists record_timeline_attachments_record_idx
  on family_private.record_timeline_attachments(record_id);
alter table family_private.record_timeline_attachments enable row level security;
revoke all on family_private.record_timeline_attachments from public,anon,authenticated;

create or replace function family_private.list_family_event_records(input_person uuid)
returns table(id uuid,fact_id uuid,asset_type text,title text,caption text)
language sql stable security definer set search_path='' as $$
  with readable as materialized (
    select id,asset_type,title,caption from family_private.read_family_record_context(input_person)
    where removed_at is null and public.family_place_access_allowed()
  ), candidates as materialized (
    select a.id,e.fact_id,a.asset_type,a.title,a.caption
    from readable a join family_private.record_events e on e.record_id=a.id
    union
    select a.id,e.fact_id,a.asset_type,a.title,a.caption
    from readable a join family_private.record_timeline_attachments e on e.record_id=a.id
  ), visible_collaborative as materialized (
    select (event->>'id')::uuid as id
    from public.list_family_timeline_with_people(input_person) event
    where exists(select from candidates)
  )
  select c.id,c.fact_id,c.asset_type,c.title,c.caption
  from candidates c
  join public.family_person_profile_facts f on f.id=c.fact_id
  where f.removed_at is null and case when f.collaborative
    then exists(select from visible_collaborative e where e.id=f.id)
    else family_private.event_visible_on_person(input_person,f.id) end
  order by c.id,f.created_at,c.fact_id;
$$;

create or replace function family_private.submit_family_record_timeline_targets(
  input_person uuid,input_targets jsonb,input_event jsonb,input_assets uuid[]
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  source public.persons;
  destination public.persons;
  item record;
  asset uuid;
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
      if exists(select from unnest(input_assets) a(id)
        where not exists(select from public.family_record_assets r where r.id=a.id
          and r.owner_user_id=auth.uid() and r.family_id=source.family_id and r.ready and r.removed_at is null))
      then raise insufficient_privilege; end if;
      fact:=(item.value->>'id')::uuid;
      if exists(select from public.family_person_profile_facts f where f.id=fact) then
        if not exists(select from public.family_person_profile_facts f where f.id=fact
          and f.person_id=destination.id and f.created_by=auth.uid() and f.removed_at is null)
          or exists(select from unnest(input_assets) a(id) where not exists(
            select from family_private.record_timeline_attachments attachment
            where attachment.record_id=a.id and attachment.fact_id=fact
          )) then raise insufficient_privilege; end if;
      else
        if destination.id=input_person and jsonb_typeof(input_event->'audience')='object' then
          scope:=input_event->'audience'->>'scope';
          groups:=array(select value::uuid from jsonb_array_elements_text(
            coalesce(input_event->'audience'->'groupIds','[]'::jsonb)));
        else
          defaults:=public.family_person_timeline_area(destination.id);
          scope:=defaults->>'scope';
          groups:=array(select (chosen->>'id')::uuid from jsonb_array_elements(defaults->'groups') chosen
            where (chosen->>'can_select')::boolean and (defaults->'group_ids') ? (chosen->>'id'));
        end if;
        -- Each timeline owns its event. Only the source media is shared.
        fact:=family_private.save_family_event(destination.id,fact,'other',input_event->>'label',
          (input_event->>'year')::integer,(input_event->>'month')::smallint,(input_event->>'day')::smallint,
          input_event->>'detail',scope,groups,array[destination.id],true);
        insert into family_private.record_timeline_attachments(fact_id,record_id)
          select distinct fact,a.id from unnest(input_assets) a(id);
      end if;
      outcome:=outcome||jsonb_build_object(destination.id,'published');
    end if;
  end loop;
  return outcome;
end;
$$;

create or replace function public.submit_family_record_timeline_targets(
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
