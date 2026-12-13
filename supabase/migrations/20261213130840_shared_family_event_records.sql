begin;

alter table public.family_person_profile_facts
  add column show_in_timeline boolean not null default true;

create table family_private.record_events (
  record_id uuid primary key references public.family_record_assets(id) on delete cascade,
  fact_id uuid not null references public.family_person_profile_facts(id) on delete cascade
);
create index record_events_fact_id on family_private.record_events(fact_id);
alter table family_private.record_events enable row level security;
revoke all on family_private.record_events from public,anon,authenticated;

create function family_private.event_visible_on_person(input_person uuid,input_fact uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from public.family_person_profile_facts f
    where f.id=input_fact and f.removed_at is null
      and public.family_place_access_allowed()
      and family_private.record_shelf_person(f.family_id,input_person)
      and (
        (f.collaborative and exists(
          select from public.list_family_timeline_with_people(input_person) item
          where item->>'id'=input_fact::text))
        or (not f.collaborative and f.person_id=input_person and (
          exists(select from public.families t where t.id=f.family_id and t.owner_user_id=auth.uid())
          or public.family_shared_record_visible('fact',f.id)))
      )
  );
$$;

create function family_private.save_family_event(
  input_person uuid,input_fact uuid,input_kind text,input_label text,input_year integer,
  input_month smallint,input_day smallint,input_detail text,input_scope text,input_groups uuid[],
  input_people uuid[],input_show boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
  if input_fact is null or input_show is null or nullif(btrim(input_label),'') is null
    or (input_show and input_year is null and not exists (
      select from public.family_person_profile_facts f where f.id=input_fact and f.created_by=auth.uid()
        and f.person_id=input_person and f.show_in_timeline and f.event_year is null and f.removed_at is null
    )) then raise invalid_parameter_value; end if;
  saved:=public.save_family_timeline_with_people(input_person,input_fact,input_kind,input_label,input_year,
    input_month,input_day,input_detail,input_scope,input_groups,input_people);
  update public.family_person_profile_facts set show_in_timeline=input_show where id=saved and created_by=auth.uid()
    and collaborative and removed_at is null;
  if not found then raise insufficient_privilege; end if;
  return saved;
end;
$$;

create function public.save_family_event(
  input_person uuid,input_fact uuid,input_kind text,input_label text,input_year integer,
  input_month smallint,input_day smallint,input_detail text,input_scope text,input_groups uuid[],
  input_people uuid[],input_show boolean)
returns uuid language sql security invoker set search_path=''
begin atomic
  select family_private.save_family_event(input_person,input_fact,input_kind,input_label,input_year,
    input_month,input_day,input_detail,input_scope,input_groups,input_people,input_show);
end;

create function family_private.save_family_records_with_event(
  input_person uuid,input_people uuid[],input_records jsonb,input_event jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  target uuid; requested uuid; grouping text; payload jsonb; tree uuid; record_key uuid;
  event_scope text; event_groups uuid[]; defaults jsonb;
begin
  grouping:=input_event->>'mode';
  requested:=(input_event->>'id')::uuid;
  if grouping is null or grouping not in ('new','existing') or requested is null
    or coalesce(jsonb_array_length(input_records),0)=0 or not coalesce(input_person=any(input_people),false)
    then raise invalid_parameter_value; end if;
  select p.family_id into tree from public.persons p
  where p.id=input_person and family_private.record_shelf_person(p.family_id,p.id);
  if tree is null or not public.family_place_access_allowed() or cardinality(input_people)>100
    or exists(select from unnest(input_people) id where id is null or not family_private.record_shelf_person(tree,id))
  then raise insufficient_privilege; end if;
  for record_key in select distinct (item->>'id')::uuid from jsonb_array_elements(input_records) item order by 1
  loop
    perform 1 from public.family_record_assets a where a.id=record_key and a.family_id=tree
      and a.owner_user_id=auth.uid() and a.removed_at is null for update;
    if not found then raise insufficient_privilege; end if;
  end loop;
  if grouping='new' then
    if jsonb_typeof(input_event->'audience')='object' then
      event_scope:=input_event->'audience'->>'scope';
      event_groups:=array(select value::uuid from jsonb_array_elements_text(
        coalesce(input_event->'audience'->'groupIds','[]'::jsonb)));
    else
      defaults:=public.family_person_timeline_area(input_person);
      event_scope:=defaults->>'scope';
      event_groups:=array(
        select (chosen->>'id')::uuid from jsonb_array_elements(defaults->'groups') chosen
        where (chosen->>'can_select')::boolean and (defaults->'group_ids') ? (chosen->>'id')
      );
    end if;
    if event_scope is null or (event_scope='group' and cardinality(event_groups)=0) then
      raise exception '出来事の共有先を選んでください' using errcode='22023';
    end if;
    target:=family_private.save_family_event(input_person,requested,'other',input_event->>'label',
      (input_event->>'year')::integer,(input_event->>'month')::smallint,(input_event->>'day')::smallint,
      input_event->>'detail',event_scope,event_groups,input_people,(input_event->>'show')::boolean);
  else
    if not family_private.event_visible_on_person(input_person,requested) then raise insufficient_privilege; end if;
    target:=requested;
  end if;
  select jsonb_agg(item || jsonb_build_object('display_on_timeline',false)) into payload
  from jsonb_array_elements(input_records) item;
  perform public.save_family_record_shelf_with_scope(payload,input_people,input_person);
  insert into family_private.record_events(record_id,fact_id)
  select a.id,target from jsonb_array_elements(input_records) item
  join public.family_record_assets a on a.id=(item->>'id')::uuid
  where a.owner_user_id=auth.uid() and a.ready and a.removed_at is null
  on conflict(record_id) do update set fact_id=excluded.fact_id;
end;
$$;

create function public.save_family_records_with_event(
  input_person uuid,input_people uuid[],input_records jsonb,input_event jsonb)
returns void language sql security invoker set search_path=''
begin atomic
  select family_private.save_family_records_with_event(input_person,input_people,input_records,input_event);
end;

create function family_private.list_family_event_records(input_person uuid)
returns table(id uuid,fact_id uuid,asset_type text,title text,caption text)
language sql stable security definer set search_path='' as $$
  with candidates as materialized (
    select a.id,e.fact_id,a.asset_type,a.title,a.caption from family_private.read_family_record_context(input_person) a
    join family_private.record_events e on e.record_id=a.id
    where a.removed_at is null
  ), events as materialized (
    select distinct c.fact_id from candidates c where family_private.event_visible_on_person(input_person,c.fact_id)
  )
  select c.id,c.fact_id,c.asset_type,c.title,c.caption from candidates c join events e using(fact_id)
  order by c.id;
$$;

create function public.list_family_event_records(input_person uuid)
returns table(id uuid,fact_id uuid,asset_type text,title text,caption text)
language sql stable security invoker set search_path=''
begin atomic
  select * from family_private.list_family_event_records(input_person);
end;

revoke all on function family_private.event_visible_on_person(uuid,uuid),
  family_private.save_family_event(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[],boolean),
  public.save_family_event(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[],boolean),
  family_private.save_family_records_with_event(uuid,uuid[],jsonb,jsonb),
  public.save_family_records_with_event(uuid,uuid[],jsonb,jsonb),
  family_private.list_family_event_records(uuid),public.list_family_event_records(uuid)
from public,anon,authenticated;
grant execute on function
  family_private.save_family_event(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[],boolean),
  public.save_family_event(uuid,uuid,text,text,integer,smallint,smallint,text,text,uuid[],uuid[],boolean),
  family_private.save_family_records_with_event(uuid,uuid[],jsonb,jsonb),
  public.save_family_records_with_event(uuid,uuid[],jsonb,jsonb),
  family_private.list_family_event_records(uuid),public.list_family_event_records(uuid)
to authenticated;

commit;
