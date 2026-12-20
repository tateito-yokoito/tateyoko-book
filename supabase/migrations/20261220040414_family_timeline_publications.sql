begin;

alter table family_private.person_edit_permissions drop constraint person_edit_permissions_capability_check,
  add constraint person_edit_permissions_capability_check check(capability in ('profile','timeline_add','timeline_edit','timeline_approve'));

create table family_private.timeline_publication_requests (
  id uuid primary key,
  person_id uuid not null references public.persons(id),
  requested_by uuid not null references auth.users(id),
  status text not null default 'pending' check(status in ('pending','published','rejected','cancelled')),
  event jsonb not null,
  created_at timestamptz not null default now()
);
create index timeline_pub_pending on family_private.timeline_publication_requests(person_id,status);
create table family_private.timeline_publication_sources (
  request_id uuid not null references family_private.timeline_publication_requests(id) on delete cascade,
  asset_id uuid not null references public.family_record_assets(id),
  locator uuid not null references public.persons(id),
  revision text not null,
  primary key(request_id,asset_id)
);
create index timeline_pub_source_asset on family_private.timeline_publication_sources(asset_id);

create table family_private.timeline_publications (
  fact_id uuid primary key references public.family_person_profile_facts(id) deferrable initially deferred,
  person_id uuid not null references public.persons(id),
  confirmed_by uuid not null references auth.users(id),
  confirmed_at timestamptz not null default now()
);
create table family_private.timeline_retained_media (
  asset_id uuid primary key references public.family_record_assets(id) deferrable initially deferred,
  fact_id uuid not null references family_private.timeline_publications(fact_id),
  source_asset uuid not null references public.family_record_assets(id),
  storage_asset uuid not null references public.family_record_assets(id),
  object_id uuid not null,
  object_version text,
  object_path text not null,
  source_author uuid not null references auth.users(id)
);
create index timeline_retention_storage on family_private.timeline_retained_media(storage_asset);
create table family_private.family_record_person_optouts (
  asset_id uuid not null references public.family_record_assets(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key(asset_id,person_id)
);
alter table family_private.timeline_publication_requests enable row level security;
alter table family_private.timeline_publication_sources enable row level security;
alter table family_private.timeline_publications enable row level security;
alter table family_private.timeline_retained_media enable row level security;
alter table family_private.family_record_person_optouts enable row level security;
revoke all on family_private.timeline_publication_requests,family_private.timeline_publication_sources,
  family_private.timeline_publications,family_private.timeline_retained_media,family_private.family_record_person_optouts
  from public,anon,authenticated;

create function family_private.timeline_uses_publication(p public.persons) returns boolean
language sql stable set search_path='' as $$
  select not coalesce(p.is_deceased,false) and exists(
    select from public.user_person_links l where l.person_id=p.id and l.role='self');
$$;

create function family_private.timeline_publication_allowed(p public.persons, item text) returns boolean
language sql stable set search_path='' as $$
  select public.family_place_access_allowed() and family_private.record_shelf_person(p.family_id,p.id)
    and (public.family_ring_is_self(p.id) or exists(
      select from family_private.person_edit_permissions ep
      join public.user_person_links actor on actor.person_id=p.id and actor.role='self'
      where ep.person_id=p.id and ep.editor_id=auth.uid() and ep.capability=item and ep.enabled
        and family_private.timeline_uses_publication(p) and family_private.profile_family_account(p.family_id,actor.user_id)
        and family_private.profile_family_account(p.family_id,auth.uid())
    ));
$$;
create function public.family_timeline_publication_options(input_person uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('active',family_private.timeline_uses_publication(p),'is_self',public.family_ring_is_self(p.id),
    'can_publish',family_private.timeline_publication_allowed(p,'timeline_add'),
    'can_edit',family_private.timeline_publication_allowed(p,'timeline_edit'),
    'can_approve',family_private.timeline_publication_allowed(p,'timeline_approve'))
  from public.persons p where p.id=input_person and public.family_place_access_allowed()
    and family_private.record_shelf_person(p.family_id,p.id);
$$;

create function public.set_family_timeline_edit_permission(input_person uuid,input_editor uuid,input_capability text,input_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons;
begin
  if not public.family_place_access_allowed() or not public.family_ring_is_self(input_person)
    or not public.family_tree_person_visible(input_person)
    or input_editor is null or input_editor=auth.uid() or input_enabled is null
    or input_capability is null or input_capability not in ('timeline_add','timeline_edit','timeline_approve') then
    raise insufficient_privilege;
  end if;
  select * into strict p from public.persons where id=input_person and not coalesce(is_deceased,false) for update;
  if input_enabled and not family_private.profile_family_account(p.family_id,input_editor) then raise insufficient_privilege; end if;
  insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
    values(input_person,input_editor,input_capability,'person',input_enabled)
  on conflict(person_id,editor_id,capability) do update set enabled=excluded.enabled,origin='person',changed_at=now()
    where person_edit_permissions.enabled is distinct from excluded.enabled;
end;
$$;

create function family_private.timeline_media_path(input_owner uuid,input_asset uuid,input_adjustment uuid)
returns text language sql stable security definer set search_path='' as $$
  select coalesce(
    case when input_adjustment is null then (select m.object_path from family_private.timeline_retained_media m where m.asset_id=input_asset) end,
    public.family_record_media_path(input_owner,input_asset,input_adjustment));
$$;

create function family_private.record_media_revision(a public.family_record_assets, source_person uuid)
returns text language sql stable set search_path='' as $$
  select jsonb_build_array(a.title,a.caption,a.event_year,a.event_month,a.event_day,a.adjustment_id,
    (select to_jsonb(s) from family_private.record_asset_scopes s where s.asset_id=a.id),
    (select to_jsonb(s) from family_private.person_record_scopes s where s.person_id=source_person))::text;
$$;

create function family_private.finalize_timeline_publication(input_id uuid,input_direct boolean)
returns void language plpgsql security definer set search_path='' as $$
declare request family_private.timeline_publication_requests; p public.persons; source public.family_record_assets;
  item family_private.timeline_publication_sources; who uuid; new_asset uuid; media storage.objects; storage_id uuid;
  initial_scope text; initial_groups uuid[]; record_scope text; record_groups uuid[]; page_scope text; page_groups uuid[];
  current_scope text:='tree'; current_groups uuid[]:='{}'; target_audience uuid; year smallint; month smallint; day smallint;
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
  year:=nullif(request.event->>'year','')::smallint;
  month:=nullif(request.event->>'month','')::smallint;
  day:=nullif(request.event->>'day','')::smallint;

  insert into family_private.timeline_publications(fact_id,person_id,confirmed_by) values(input_id,p.id,auth.uid());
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
    if initial_scope<>'group' then initial_groups:='{}'; end if;
    if current_scope='private' or initial_scope='private' then current_scope:='private'; current_groups:='{}';
    elsif initial_scope='group' then
      current_groups:=case when current_scope='group'
        then array(select unnest(current_groups) intersect select unnest(initial_groups)) else initial_groups end;
      current_scope:=case when cardinality(current_groups)>0 then 'group' else 'private' end;
    end if;

    new_asset:=gen_random_uuid();
    insert into family_private.timeline_retained_media(asset_id,fact_id,source_asset,storage_asset,object_id,object_version,object_path,source_author)
      values(new_asset,input_id,source.id,storage_id,media.id,media.version,media.name,source.owner_user_id);
    insert into public.family_record_assets(id,owner_user_id,family_id,asset_type,title,caption,event_year,event_month,event_day,ready)
      values(new_asset,who,p.family_id,source.asset_type,source.title,source.caption,year,month,day,true);
    insert into public.family_record_people(record_id,person_id) values(new_asset,p.id);
    insert into family_private.record_asset_scopes(asset_id,scope,group_ids,is_override) values(new_asset,initial_scope,initial_groups,true);
  end loop;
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

create function public.submit_family_timeline_publication(
  input_person uuid,input_id uuid,input_event jsonb,input_asset_ids uuid[] default '{}'
) returns text language plpgsql security definer set search_path='' as $$
declare p public.persons; existing family_private.timeline_publication_requests; source public.family_record_assets;
  asset uuid; direct boolean; year int; month int; day int;
begin
  select * into strict p from public.persons where id=input_person;
  if not public.family_place_access_allowed() or not family_private.record_shelf_person(p.family_id,p.id)
    or not family_private.timeline_uses_publication(p) then raise insufficient_privilege; end if;
  if input_id is null or length(btrim(coalesce(input_event->>'label',''))) not between 1 and 120
    or coalesce(input_event->>'kind','other') not in ('birth','death','education','employment','marriage','residence','other')
    or length(coalesce(input_event->>'detail',''))>5000 or cardinality(coalesce(input_asset_ids,'{}'))>16 then raise invalid_parameter_value; end if;
  year:=nullif(input_event->>'year','')::int; month:=nullif(input_event->>'month','')::int; day:=nullif(input_event->>'day','')::int;
  if year is null or year not between 1000 and 9999 or month not between 1 and 12
    or (day is not null and (month is null or day<1 or day>extract(day from (make_date(year,month,1)+interval '1 month - 1 day'))))
    then raise invalid_parameter_value; end if;
  direct:=family_private.timeline_publication_allowed(p,'timeline_add');
  perform pg_advisory_xact_lock(hashtextextended(input_id::text,0));
  select * into existing from family_private.timeline_publication_requests where id=input_id;
  if existing.id is not null then
    if existing.person_id<>p.id or existing.requested_by<>auth.uid() then raise insufficient_privilege; end if;
    return existing.status;
  end if;
  insert into family_private.timeline_publication_requests(id,person_id,requested_by,event)
    values(input_id,p.id,auth.uid(),input_event||jsonb_build_object('label',btrim(input_event->>'label')));
  if array_position(input_asset_ids,null) is not null then raise invalid_parameter_value; end if;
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

create function public.review_family_timeline_publication(input_id uuid,input_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare request family_private.timeline_publication_requests; p public.persons;
begin
  select * into strict request from family_private.timeline_publication_requests where id=input_id;
  select * into strict p from public.persons where id=request.person_id;
  if input_approve is null or request.status<>'pending'
    or not family_private.timeline_publication_allowed(p,'timeline_approve') then raise insufficient_privilege; end if;
  if input_approve then perform family_private.finalize_timeline_publication(input_id,false);
  else update family_private.timeline_publication_requests set status='rejected' where id=input_id and status='pending'; end if;
end;
$$;

create function public.family_timeline_publication_inbox(input_person uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,
    'label',case when readiness.ready then r.event->>'label' else '内容の再確認が必要なリクエスト' end,
    'year',case when readiness.ready then r.event->>'year' end,
    'memo',case when readiness.ready then r.event->>'detail' end,'assets',case when readiness.ready then (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'kind',a.asset_type)),'[]')
      from family_private.timeline_publication_sources s
      cross join lateral family_private.read_family_record_context(s.locator,s.asset_id) a
      where s.request_id=r.id) else '[]'::jsonb end,'ready',readiness.ready) order by r.created_at),'[]')
  from family_private.timeline_publication_requests r join public.persons p on p.id=r.person_id
  cross join lateral (select not exists(select from family_private.timeline_publication_sources s
    where s.request_id=r.id and not exists(select from family_private.read_family_record_context(s.locator,s.asset_id) a
      where s.revision=family_private.record_media_revision(a,s.locator))) as ready) readiness
  where r.person_id=input_person and r.status='pending' and family_private.timeline_publication_allowed(p,'timeline_approve');
$$;

create function family_private.guard_new_timeline_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null
    and exists(select from public.persons p where p.id=new.person_id and family_private.timeline_uses_publication(p))
    and not exists(select from family_private.timeline_publications t where t.fact_id=new.id and t.person_id=new.person_id)
    and (tg_op='INSERT' or old.person_id<>new.person_id) then
    raise exception 'この年表には掲載操作またはリクエストから追加してください。' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger guard_new_timeline_publication before insert or update of show_in_timeline,person_id
on public.family_person_profile_facts for each row execute function family_private.guard_new_timeline_publication();

create function family_private.guard_record_timeline_shortcut() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.timeline_person_id is not null and (tg_op='INSERT' or old.timeline_person_id is distinct from new.timeline_person_id)
    and exists(select from public.persons p where p.id=new.timeline_person_id and family_private.timeline_uses_publication(p))
    then raise exception '年表への掲載には掲載操作またはリクエストが必要です。' using errcode='42501'; end if;
  return new;
end;
$$;
create trigger guard_record_timeline_shortcut before insert or update of timeline_person_id on public.family_record_assets
for each row execute function family_private.guard_record_timeline_shortcut();

create function public.edit_confirmed_family_timeline_event(input_fact uuid,input_event jsonb,input_delete boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare fact public.family_person_profile_facts; p public.persons; target_scope text; target_groups uuid[]; saved_scope uuid;
begin
  select f.* into strict fact from public.family_person_profile_facts f
    join family_private.timeline_publications confirmed on confirmed.fact_id=f.id
    where f.id=input_fact and f.removed_at is null for update of f;
  select * into strict p from public.persons where id=fact.person_id;
  if input_delete is null or not family_private.timeline_publication_allowed(p,'timeline_edit')
    or not family_private.event_visible_on_person(p.id,fact.id) then raise insufficient_privilege; end if;
  if input_delete then
    update public.family_person_profile_facts set removed_at=now() where id=fact.id;
    return;
  end if;
  if length(btrim(coalesce(input_event->>'label',''))) not between 1 and 120
    or coalesce(input_event->>'kind','other') not in ('birth','death','education','employment','marriage','residence','other')
    or length(coalesce(input_event->>'detail',''))>5000 then raise invalid_parameter_value; end if;
  update public.family_person_profile_facts
    set label=btrim(input_event->>'label'),detail=coalesce(input_event->>'detail',''),
      fact_type=coalesce(input_event->>'kind',fact.fact_type),
      event_year=nullif(input_event->>'year','')::smallint,event_month=nullif(input_event->>'month','')::smallint,event_day=nullif(input_event->>'day','')::smallint
    where id=fact.id;
  if public.family_ring_is_self(p.id) and jsonb_typeof(input_event->'audience')='object' then
    target_scope:=input_event#>>'{audience,scope}';
    target_groups:=array(select value::uuid from jsonb_array_elements_text(coalesce(input_event#>'{audience,groupIds}','[]')));
    perform family_private.family_record_check_scope(p.family_id,target_scope,target_groups);
    update family_private.record_audiences set scope=target_scope,changed_by=auth.uid(),changed_at=now()
      where fact_id=fact.id returning id into strict saved_scope;
    delete from family_private.record_audience_groups where audience_id=saved_scope;
    insert into family_private.record_audience_groups select saved_scope,g from unnest(target_groups) g;
  end if;
end;
$$;

create function family_private.cancel_publications_when_source_removed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.removed_at is null and new.removed_at is not null then
    update family_private.timeline_publication_requests r set status='cancelled'
      where r.status='pending' and exists(select from family_private.timeline_publication_sources s
        where s.request_id=r.id and s.asset_id=new.id);
    -- Retired originals need another cleanup opportunity when a recipient
    -- removes the last surviving reference.
    insert into family_private.family_storage_sweep_queue(bucket,path,object_id,version,eligible_at)
    select o.bucket_id,o.name,o.id,o.version,now()+interval '7 days'
      from family_private.timeline_retained_media m join public.family_record_assets a on a.id=m.storage_asset
      join storage.objects o on o.bucket_id='family-record-media' and o.name=m.object_path and o.id=m.object_id
      where m.asset_id=new.id and a.removed_at is not null
    on conflict(bucket,path) do nothing;
  end if;
  return new;
end;
$$;
create trigger cancel_publications_when_source_removed after update of removed_at on public.family_record_assets
for each row execute function family_private.cancel_publications_when_source_removed();

create function public.remove_my_family_record_association(input_asset uuid,input_person uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.family_record_assets;
begin
  select * into strict a from public.family_record_assets where id=input_asset and ready and removed_at is null for update;
  if not public.family_place_access_allowed() or not public.family_ring_is_self(input_person)
    or not family_private.record_shelf_person(a.family_id,input_person)
    or a.owner_user_id=auth.uid()
    or not exists(select from public.family_record_people l where l.record_id=input_asset and l.person_id=input_person)
    then raise insufficient_privilege; end if;
  insert into family_private.family_record_person_optouts values(input_asset,input_person) on conflict do nothing;
  delete from public.family_record_people where record_id=input_asset and person_id=input_person;
  update family_private.timeline_publication_requests r set status='cancelled' where r.person_id=input_person and r.status='pending'
    and exists(select from family_private.timeline_publication_sources s where s.request_id=r.id and s.asset_id=input_asset);
end;
$$;
create function family_private.prevent_opted_out_record_association() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from family_private.family_record_person_optouts r where r.asset_id=new.record_id and r.person_id=new.person_id)
    then return null; end if;
  return new;
end;
$$;
create trigger prevent_opted_out_record_association before insert on public.family_record_people
for each row execute function family_private.prevent_opted_out_record_association();

-- Linking a media record to a confirmed event must use the independent copy.
create function family_private.guard_confirmed_timeline_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from family_private.timeline_publications t where t.fact_id=new.fact_id)
    and not exists(select from family_private.timeline_retained_media m where m.fact_id=new.fact_id and m.asset_id=new.record_id)
    then raise insufficient_privilege; end if;
  return new;
end;
$$;
create trigger guard_confirmed_timeline_media before insert or update of fact_id,record_id on family_private.record_events
for each row execute function family_private.guard_confirmed_timeline_media();

-- Reuse existing media endpoints, inspection, and reference locks. Stored
-- originals continue to use the same physical object and quota entry.
do $update$
declare target record; definition text;
begin
  for target in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','family_private') and p.proname in (
      'guard_family_media_references','require_inspected_family_upload','resolve_family_record_context',
      'resolve_family_ring_record','resolve_family_timeline_record','resolve_family_timeline_attachment',
      'attach_family_record_to_timeline','add_book_record_photo','resolve_book_record_photo',
      'add_family_ring_record','attach_family_record_to_ring','review_book_record_photo','copy_book_record_photo',
      'book_record_photo_source','resolve_book_record_photo_source','book_record_photo_sources'
    ) and position('public.family_record_media_path(' in p.prosrc)>0
  loop
    definition:=pg_get_functiondef(target.oid);
    execute replace(definition,'public.family_record_media_path(','family_private.timeline_media_path(');
  end loop;

  select pg_get_functiondef('family_private.family_storage_unreferenced_record(uuid)'::regprocedure) into definition;
  if position('select not exists' in definition)=0 then raise exception 'Unexpected record retention rule'; end if;
  execute replace(definition,'select not exists',
    'select not exists(select from family_private.timeline_retained_media retained join public.family_record_assets a on a.id=retained.asset_id and a.ready and a.removed_at is null where retained.storage_asset=input_asset) and not exists');

  select pg_get_functiondef('family_private.family_storage_sweep_eligible(text,text,uuid,text)'::regprocedure) into definition;
  if position('and not a.ready and a.removed_at is null and family_private.family_storage_unreferenced_record' in definition)=0
    then raise exception 'Unexpected orphan eligibility rule'; end if;
  execute replace(definition,'and not a.ready and a.removed_at is null and family_private.family_storage_unreferenced_record',
    'and not a.ready and family_private.family_storage_unreferenced_record');

  select pg_get_functiondef('family_private.read_family_record_context(uuid,uuid)'::regprocedure) into definition;
  if position('and (input_asset is null or a.id=input_asset)' in definition)=0 then raise exception 'Unexpected context rule'; end if;
  execute replace(definition,'and (input_asset is null or a.id=input_asset)',
    'and (input_asset is null or a.id=input_asset) and not exists(
      select from family_private.timeline_retained_media accepted
      join public.family_record_assets child on child.id=accepted.asset_id and child.ready and child.removed_at is null
      join family_private.timeline_publications t on t.fact_id=accepted.fact_id and t.person_id=p.id
      where accepted.source_asset=a.id and input_asset is null)');
  select pg_get_functiondef('public.list_family_timeline_with_people(uuid)'::regprocedure) into definition;
  if position('to_jsonb(f)||jsonb_build_object(' in definition)=0 then raise exception 'Unexpected timeline projection'; end if;
  execute replace(definition,'to_jsonb(f)||jsonb_build_object(',
    'to_jsonb(f)||jsonb_build_object(''confirmed_publication'',exists(
      select from family_private.timeline_publications t where t.fact_id=f.id),');
  select pg_get_functiondef('public.family_profile_edit_permissions(uuid)'::regprocedure) into definition;
  definition:=replace(definition,'select ep.editor_id,','select distinct ep.editor_id,');
  definition:=replace(definition,'ep.capability=''profile'' and ep.enabled','ep.enabled');
  execute replace(definition,'''enabled'',coalesce(permission.enabled,false),''available'',candidate.available',
    '''enabled'',coalesce(permission.enabled,false),''available'',candidate.available,''timeline'',coalesce((
      select jsonb_object_agg(t.capability,t.enabled) from family_private.person_edit_permissions t
      where t.person_id=input_person and t.editor_id=candidate.user_id and t.capability like ''timeline_%''
    ),''{}''::jsonb)');
  select pg_get_functiondef('public.accept_family_invitation_with_profile_edit(text,boolean)'::regprocedure) into definition;
  execute replace(definition,'on conflict(person_id,editor_id,capability) do nothing;',
    'on conflict(person_id,editor_id,capability) do nothing;
     insert into family_private.person_edit_permissions(person_id,editor_id,capability,origin,enabled)
       select inv.person_id,inv.issuer_id,k,''invitation'',input_profile_edit
       from unnest(array[''timeline_add'',''timeline_edit'',''timeline_approve'']) k
       on conflict(person_id,editor_id,capability) do nothing;');
end;
$update$;

revoke all on function family_private.timeline_uses_publication(public.persons),
  family_private.timeline_publication_allowed(public.persons,text),family_private.timeline_media_path(uuid,uuid,uuid),
  family_private.record_media_revision(public.family_record_assets,uuid),family_private.finalize_timeline_publication(uuid,boolean),
  family_private.guard_new_timeline_publication(),family_private.guard_record_timeline_shortcut(),
  family_private.cancel_publications_when_source_removed(),family_private.prevent_opted_out_record_association(),family_private.guard_confirmed_timeline_media(),
  public.family_timeline_publication_options(uuid),public.set_family_timeline_edit_permission(uuid,uuid,text,boolean),
  public.submit_family_timeline_publication(uuid,uuid,jsonb,uuid[]),public.review_family_timeline_publication(uuid,boolean),
  public.family_timeline_publication_inbox(uuid),public.edit_confirmed_family_timeline_event(uuid,jsonb,boolean),
  public.remove_my_family_record_association(uuid,uuid) from public,anon,authenticated;
grant execute on function public.family_timeline_publication_options(uuid),public.set_family_timeline_edit_permission(uuid,uuid,text,boolean),
  public.submit_family_timeline_publication(uuid,uuid,jsonb,uuid[]),public.review_family_timeline_publication(uuid,boolean),
  public.family_timeline_publication_inbox(uuid),public.edit_confirmed_family_timeline_event(uuid,jsonb,boolean),
  public.remove_my_family_record_association(uuid,uuid) to authenticated;
commit;
