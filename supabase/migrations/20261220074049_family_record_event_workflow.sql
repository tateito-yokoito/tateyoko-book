begin;

create table family_private.record_only_events (
  fact_id uuid primary key references public.family_person_profile_facts(id) on delete cascade deferrable initially deferred,
  person_id uuid not null references public.persons(id) on delete cascade
);
alter table family_private.record_only_events enable row level security;
revoke all on family_private.record_only_events from public,anon,authenticated;

create function family_private.save_record_only_event(input_family uuid,input_person uuid,input_fact uuid,
  input_event jsonb,input_people uuid[],input_scope text,input_groups uuid[])
returns uuid language plpgsql set search_path='' as $$
declare label text:=btrim(coalesce(input_event->>'label','')); existing public.family_person_profile_facts;
begin
  if length(label) not between 1 and 120 or length(coalesce(input_event->>'detail',''))>5000 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('family-collaborative-fact:'||input_fact::text,0));
  select * into existing from public.family_person_profile_facts f where f.id=input_fact for update;
  if found then
    if existing.created_by is distinct from auth.uid() or existing.person_id<>input_person or existing.removed_at is not null
      or not exists(select from family_private.record_only_events r where r.fact_id=input_fact) then
      raise insufficient_privilege;
    end if;
    return input_fact;
  end if;
  insert into family_private.record_only_events values(input_fact,input_person);
  insert into public.family_person_profile_facts(id,family_id,person_id,created_by,fact_type,label,detail,event_year,
    event_month,event_day,collaborative,show_in_timeline)
  values(input_fact,input_family,input_person,auth.uid(),'other',label,coalesce(input_event->>'detail',''),
    (input_event->>'year')::int,(input_event->>'month')::smallint,(input_event->>'day')::smallint,true,false);
  perform family_private.write_collaborative_audience(input_family,'fact',input_fact,input_scope,input_groups);
  insert into family_private.timeline_fact_people(fact_id,person_id)
    select input_fact,id from unnest(input_people) id where id<>input_person on conflict do nothing;
  return input_fact;
end;
$$;
revoke all on function family_private.save_record_only_event(uuid,uuid,uuid,jsonb,uuid[],text,uuid[]) from public,anon,authenticated;


create or replace function family_private.guard_new_timeline_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null
    and exists(select from public.persons p where p.id=new.person_id and family_private.timeline_uses_publication(p))
    and not exists(select from family_private.timeline_publications t where t.fact_id=new.id and t.person_id=new.person_id)
    and (
      (tg_op='INSERT' and not (not new.show_in_timeline and exists (
        select from family_private.record_only_events r where r.fact_id=new.id and r.person_id=new.person_id
      )))
      or (tg_op='UPDATE' and (old.person_id<>new.person_id or (
        new.show_in_timeline and not old.show_in_timeline and exists (
          select from family_private.record_only_events r where r.fact_id=new.id
        )
      )))
    ) then
    raise exception 'この年表には掲載操作またはリクエストから追加してください。' using errcode='42501';
  end if;
  return new;
end;
$$;

create or replace function family_private.save_family_records_with_event(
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
    if (input_event->>'show')::boolean is false and exists(
      select from public.persons p where p.id=input_person and family_private.timeline_uses_publication(p)
    ) then
      target:=family_private.save_record_only_event(tree,input_person,requested,input_event,input_people,event_scope,event_groups);
    else
      target:=family_private.save_family_event(input_person,requested,'other',input_event->>'label',
      (input_event->>'year')::integer,(input_event->>'month')::smallint,(input_event->>'day')::smallint,
      input_event->>'detail',event_scope,event_groups,input_people,(input_event->>'show')::boolean);
    end if;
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

create or replace function family_private.finalize_timeline_publication(input_id uuid,input_direct boolean)
returns void language plpgsql security definer set search_path='' as $$
declare request family_private.timeline_publication_requests; p public.persons; source public.family_record_assets;
  item family_private.timeline_publication_sources; who uuid; new_asset uuid; media storage.objects; storage_id uuid;
  initial_scope text; initial_groups uuid[]; record_scope text; record_groups uuid[]; page_scope text; page_groups uuid[];
  current_scope text:='tree'; current_groups uuid[]:='{}'; target_audience uuid; target_fact uuid; existing_event public.family_person_profile_facts;
  target_scope text; target_groups uuid[]; year smallint; month smallint; day smallint;
begin
  perform 1 from public.family_record_assets a
    join family_private.timeline_publication_sources link on link.asset_id=a.id
    where link.request_id=input_id order by a.id for update of a;
  select * into strict request from family_private.timeline_publication_requests where id=input_id for update;
  select * into strict p from public.persons where id=request.person_id for update;
  if request.status<>'pending' or not family_private.timeline_uses_publication(p)
    or not family_private.timeline_publication_allowed(p,case when input_direct then 'timeline_add' else 'timeline_approve' end)
    or (input_direct and request.requested_by<>auth.uid()) then raise insufficient_privilege; end if;
  select l.user_id into strict who from public.user_person_links l where l.person_id=p.id and l.role='self';
  if not family_private.profile_family_account(p.family_id,who) then raise insufficient_privilege; end if;
  target_fact:=coalesce((request.event->>'target_fact')::uuid,input_id);
  if target_fact=input_id then
    year:=nullif(request.event->>'year','')::smallint;
    month:=nullif(request.event->>'month','')::smallint;
    day:=nullif(request.event->>'day','')::smallint;
    insert into family_private.timeline_publications(fact_id,person_id,confirmed_by)
      values(target_fact,p.id,auth.uid());
  else
    select f.* into strict existing_event from public.family_person_profile_facts f
      join family_private.timeline_publications t on t.fact_id=f.id and t.person_id=p.id
      where f.id=target_fact and f.show_in_timeline and f.removed_at is null for update of f;
    if not family_private.event_visible_on_person(p.id,target_fact) then raise insufficient_privilege; end if;
    year:=existing_event.event_year; month:=existing_event.event_month; day:=existing_event.event_day;
    select a.scope,array(select g.group_id from family_private.record_audience_groups g where g.audience_id=a.id)
      into strict target_scope,target_groups from family_private.record_audiences a where a.fact_id=target_fact;
  end if;
  if ((select count(*) from family_private.timeline_publication_sources s where s.request_id=input_id)
    + (select count(*) from family_private.record_events link join public.family_record_assets a on a.id=link.record_id
       where link.fact_id=target_fact and a.ready and a.removed_at is null))>10 then
    raise exception using errcode='PT409',message='timeline_attachment_limit';
  end if;
  for item in select * from family_private.timeline_publication_sources x where x.request_id=input_id order by x.asset_id loop
    select * into strict source from public.family_record_assets a where a.id=item.asset_id for update;
    if not source.ready or source.removed_at is not null or source.family_id<>p.family_id
      or not exists(select from family_private.read_family_record_context(item.locator,source.id))
      or item.revision is distinct from family_private.record_media_revision(source,item.locator) then
      raise exception '元の記録または共有範囲が変わりました。内容を確認して掲載し直してください。' using errcode='PT409';
    end if;
    if exists(select from family_private.timeline_retained_media m
      join public.family_record_assets copy on copy.id=m.asset_id and copy.ready
      join family_private.timeline_publications publication on publication.fact_id=m.fact_id
      where m.source_asset=source.id and publication.person_id=p.id) then
      raise exception 'この写真・動画はすでにこの年表に掲載されています。' using errcode='PT409';
    end if;
    select * into strict media from storage.objects o where o.bucket_id='family-record-media'
      and o.name=family_private.timeline_media_path(source.owner_user_id,source.id,source.adjustment_id);
    perform family_private.lock_family_media_reference('family-record-media',media.name);
    storage_id:=coalesce((select m.storage_asset from family_private.timeline_retained_media m where m.asset_id=source.id
      and source.adjustment_id is null),source.id);
    select coalesce(s.scope,'private'),coalesce(s.group_ids,'{}') into record_scope,record_groups
      from (select 1) q left join family_private.record_asset_scopes s on s.asset_id=source.id;
    select coalesce(s.scope,'tree'),coalesce(s.group_ids,'{}') into page_scope,page_groups
      from (select 1) q left join family_private.person_record_scopes s on s.person_id=item.locator;
    initial_groups:=case when record_scope='group' and page_scope='group'
      then array(select unnest(record_groups) intersect select unnest(page_groups))
      when record_scope='group' then record_groups when page_scope='group' then page_groups else '{}' end;
    initial_scope:=case when record_scope='private' or page_scope='private'
      or ((record_scope='group' or page_scope='group') and cardinality(initial_groups)=0) then 'private'
      when cardinality(initial_groups)>0 then 'group' else 'tree' end;
    if target_scope='private' then initial_scope:='private';
    elsif target_scope='group' and initial_scope='tree' then
      initial_scope:='group'; initial_groups:=target_groups;
    elsif target_scope='group' and initial_scope='group' then
      initial_groups:=array(select unnest(initial_groups) intersect select unnest(target_groups));
      if cardinality(initial_groups)=0 then initial_scope:='private'; end if;
    end if;
    if initial_scope<>'group' then initial_groups:='{}'; end if;
    if current_scope='private' or initial_scope='private' then current_scope:='private'; current_groups:='{}';
    elsif initial_scope='group' then
      current_groups:=case when current_scope='group'
        then array(select unnest(current_groups) intersect select unnest(initial_groups)) else initial_groups end;
      current_scope:=case when cardinality(current_groups)>0 then 'group' else 'private' end;
    end if;

    new_asset:=gen_random_uuid();
    insert into family_private.timeline_retained_media(asset_id,fact_id,source_asset,storage_asset,object_id,object_version,object_path,source_author)
      values(new_asset,target_fact,source.id,storage_id,media.id,media.version,media.name,source.owner_user_id);
    insert into public.family_record_assets(id,owner_user_id,family_id,asset_type,title,caption,event_year,event_month,event_day,ready)
      values(new_asset,who,p.family_id,source.asset_type,source.title,source.caption,year,month,day,true);
    insert into public.family_record_people(record_id,person_id) values(new_asset,p.id);
    insert into family_private.record_asset_scopes(asset_id,scope,group_ids,is_override) values(new_asset,initial_scope,initial_groups,true);
    if target_fact<>input_id then
      insert into family_private.record_events(record_id,fact_id) values(new_asset,target_fact);
    end if;
  end loop;
  if target_fact<>input_id then
    update family_private.timeline_publication_requests set status='published' where id=input_id;
    return;
  end if;
  if not found then
    select coalesce(t.scope,'tree'),coalesce(t.group_ids,'{}') into current_scope,current_groups
    from (select 1) q left join family_private.person_timeline_scopes t on t.person_id=p.id;
    if not input_direct then current_scope:='private'; current_groups:='{}'; end if;
  end if;
  insert into public.family_person_profile_facts(id,family_id,person_id,created_by,fact_type,label,event_year,event_month,event_day,
    detail,collaborative,show_in_timeline)
    values(input_id,p.family_id,p.id,who,coalesce(request.event->>'kind','other'),request.event->>'label',year,month,day,coalesce(request.event->>'detail',''),true,true);
  insert into family_private.record_audiences(family_id,scope,fact_id,changed_by)
    values(p.family_id,current_scope,input_id,auth.uid())
    on conflict(fact_id) do update set scope=excluded.scope,changed_by=excluded.changed_by,changed_at=now()
    returning id into target_audience;
  delete from family_private.record_audience_groups g where g.audience_id=target_audience;
  insert into family_private.record_audience_groups(audience_id,group_id)
    select target_audience,g from unnest(current_groups) g;
  insert into family_private.record_events(record_id,fact_id)
    select m.asset_id,input_id from family_private.timeline_retained_media m where m.fact_id=input_id;
  update family_private.timeline_publication_requests set status='published' where id=input_id;
end;
$$;

create or replace function public.submit_family_timeline_publication(
  input_person uuid,input_id uuid,input_event jsonb,input_asset_ids uuid[] default '{}'
) returns text language plpgsql security definer set search_path='' as $$
declare p public.persons; existing family_private.timeline_publication_requests; source public.family_record_assets;
  asset uuid; direct boolean; target uuid; pending_target uuid; submitted_event jsonb:=input_event;
  requested family_private.timeline_publication_requests; existing_event public.family_person_profile_facts; year int; month int; day int;
begin
  select * into strict p from public.persons where id=input_person;
  if not public.family_place_access_allowed() or not family_private.record_shelf_person(p.family_id,p.id)
    or not family_private.timeline_uses_publication(p) then raise insufficient_privilege; end if;
  if input_id is null or cardinality(coalesce(input_asset_ids,'{}'))>10 or array_position(input_asset_ids,null) is not null then
    raise invalid_parameter_value;
  end if;
  target:=(input_event->>'target_fact')::uuid;
  pending_target:=(input_event->>'pending_request')::uuid;
  if pending_target is not null then
    if target is not null or not coalesce(cardinality(input_asset_ids)>0,false) then raise invalid_parameter_value; end if;
    perform 1 from public.family_record_assets a where a.id=any(input_asset_ids) order by a.id for update;
    select * into strict requested from family_private.timeline_publication_requests r where r.id=pending_target for update;
    if requested.person_id<>p.id or requested.requested_by<>auth.uid() then raise insufficient_privilege; end if;
    if requested.status='pending' then
      for asset in select distinct x from unnest(input_asset_ids) x order by x loop
        select * into source from family_private.read_family_record_context(p.id,asset);
        if source.id is null or source.removed_at is not null then raise insufficient_privilege; end if;
        insert into family_private.timeline_publication_sources values(pending_target,source.id,p.id,
          family_private.record_media_revision(source,p.id)) on conflict(request_id,asset_id) do nothing;
      end loop;
      if (select count(*) from family_private.timeline_publication_sources where request_id=pending_target)>10 then
        raise exception using errcode='PT409',message='timeline_attachment_limit';
      end if;
      return 'pending';
    end if;
    if requested.status<>'published' then raise insufficient_privilege; end if;
    target:=coalesce((requested.event->>'target_fact')::uuid,requested.id);
  end if;
  if target is not null then
    if target=input_id or not coalesce(cardinality(input_asset_ids)>0,false) then raise invalid_parameter_value; end if;
    select f.* into strict existing_event from public.family_person_profile_facts f
      join family_private.timeline_publications t on t.fact_id=f.id and t.person_id=p.id
      where f.id=target and f.show_in_timeline and f.removed_at is null;
    if not family_private.event_visible_on_person(p.id,target) then raise insufficient_privilege; end if;
    submitted_event:=jsonb_build_object('label',existing_event.label,'year',existing_event.event_year,'target_fact',target);
  else
    if length(btrim(coalesce(input_event->>'label',''))) not between 1 and 120
      or coalesce(input_event->>'kind','other') not in ('birth','death','education','employment','marriage','residence','other')
      or length(coalesce(input_event->>'detail',''))>5000 then raise invalid_parameter_value; end if;
    year:=nullif(input_event->>'year','')::int; month:=nullif(input_event->>'month','')::int; day:=nullif(input_event->>'day','')::int;
    if year is null or year not between 1000 and 9999 or month not between 1 and 12
      or (day is not null and (month is null or day<1 or day>extract(day from (make_date(year,month,1)+interval '1 month - 1 day'))))
      then raise invalid_parameter_value; end if;
  end if;
  direct:=family_private.timeline_publication_allowed(p,'timeline_add');
  perform pg_advisory_xact_lock(hashtextextended(input_id::text,0));
  select * into existing from family_private.timeline_publication_requests where id=input_id;
  if existing.id is not null then
    if existing.person_id<>p.id or existing.requested_by<>auth.uid() then raise insufficient_privilege; end if;
    return existing.status;
  end if;
  insert into family_private.timeline_publication_requests(id,person_id,requested_by,event)
    values(input_id,p.id,auth.uid(),submitted_event||jsonb_build_object('label',btrim(submitted_event->>'label')));
  for asset in select distinct x from unnest(coalesce(input_asset_ids,'{}')) x order by x loop
    perform 1 from public.family_record_assets a where a.id=asset for update;
    select * into source from family_private.read_family_record_context(p.id,asset);
    if source.id is null or source.removed_at is not null then raise insufficient_privilege; end if;
    insert into family_private.timeline_publication_sources values(input_id,source.id,p.id,
      family_private.record_media_revision(source,p.id));
  end loop;
  if direct then perform family_private.finalize_timeline_publication(input_id,true); return 'published'; end if;
  return 'pending';
end;
$$;

commit;

