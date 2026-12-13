begin;

create table family_private.profile_event_records (
  person_id uuid not null references public.persons(id) on delete cascade,
  profile_event text not null check (profile_event in ('birth-year','death-year')),
  record_id uuid not null references public.family_record_assets(id) on delete cascade,
  primary key (person_id,profile_event,record_id)
);
create index profile_event_records_asset_idx on family_private.profile_event_records(record_id);
alter table family_private.profile_event_records enable row level security;
revoke all on family_private.profile_event_records from public,anon,authenticated;

-- Save the record and the link together. Reusing an existing record leaves its audience intact.
create function family_private.link_family_profile_event_record(
  input_person uuid,input_event text,input_asset uuid,input_records jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare target public.persons; asset public.family_record_assets;
begin
  if auth.uid() is null or input_event is null or input_event not in ('birth-year','death-year')
    or input_asset is null or not public.family_place_access_allowed() then
    raise insufficient_privilege;
  end if;
  select p.* into target from public.persons p join public.families f on f.id=p.family_id
    where p.id=input_person and f.owner_user_id=auth.uid()
      and family_private.record_shelf_person(p.family_id,p.id) for update of p;
  if not found then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('family_timeline_attachment:' || input_person::text,0));
  if input_records is not null then
    if jsonb_typeof(input_records) <> 'array' or jsonb_array_length(input_records) <> 1
      or (input_records->0->>'id')::uuid is distinct from input_asset then raise invalid_parameter_value; end if;
    perform 1 from public.family_record_assets a where a.id=input_asset and a.family_id=target.family_id
      and a.owner_user_id=auth.uid() and a.removed_at is null
      and (not a.ready or exists (select from family_private.profile_event_records r
        where r.person_id=input_person and r.profile_event=input_event and r.record_id=input_asset))
      for update;
    if not found then raise insufficient_privilege; end if;
    perform public.save_family_record_shelf_with_scope(input_records,array[input_person],input_person);
  end if;
  select a.* into asset from family_private.read_family_record_context(input_person,input_asset) a
    where a.family_id=target.family_id;
  if not found then raise insufficient_privilege; end if;
  if not exists (select from family_private.profile_event_records r where r.person_id=input_person
    and r.profile_event=input_event and r.record_id=input_asset)
    and (
      (select count(*) from family_private.profile_event_records r join public.family_record_assets a on a.id=r.record_id
       where r.person_id=input_person and r.profile_event=input_event and a.ready and a.removed_at is null)
      + (select count(*) from public.family_timeline_photos p
         left join public.family_person_profile_facts f on f.id=p.fact_id
         where p.person_id=input_person and p.ready and
           (p.profile_event=input_event or f.fact_type=split_part(input_event,'-',1)))
      + (select count(*) from family_private.record_events r
         join public.family_record_assets a on a.id=r.record_id and a.ready and a.removed_at is null
         join public.family_person_profile_facts f on f.id=r.fact_id and f.removed_at is null and f.show_in_timeline
         where f.person_id=input_person and f.fact_type=split_part(input_event,'-',1))
    ) >= 10 then
    raise exception using errcode='PT409', message='timeline_attachment_limit';
  end if;
  insert into family_private.profile_event_records values(input_person,input_event,input_asset)
    on conflict do nothing;
end;
$$;

create function public.link_family_profile_event_record(
  input_person uuid,input_event text,input_asset uuid,input_records jsonb default null
) returns void language sql security invoker set search_path=''
begin atomic
  select family_private.link_family_profile_event_record(input_person,input_event,input_asset,input_records);
end;

create function family_private.list_family_profile_event_records(input_person uuid)
returns table(id uuid,profile_event text,asset_type text,title text,caption text)
language sql stable security definer set search_path='' as $$
  select a.id,r.profile_event,a.asset_type,a.title,a.caption
  from family_private.profile_event_records r
  join family_private.read_family_record_context(input_person) a on a.id=r.record_id
  where auth.uid() is not null and r.person_id=input_person
    and public.family_place_access_allowed()
    and (a.owner_user_id=auth.uid() or family_private.family_person_timeline_area_allows(a.family_id,input_person))
  order by a.created_at,a.id;
$$;

create function public.list_family_profile_event_records(input_person uuid)
returns table(id uuid,profile_event text,asset_type text,title text,caption text)
language sql stable security invoker set search_path=''
begin atomic
  select * from family_private.list_family_profile_event_records(input_person);
end;

create function family_private.unlink_family_profile_event_record(input_person uuid,input_event text,input_asset uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.family_place_access_allowed() or not exists(
    select from public.persons p join public.families f on f.id=p.family_id
    where p.id=input_person and f.owner_user_id=auth.uid() and family_private.record_shelf_person(p.family_id,p.id)
  ) then raise insufficient_privilege; end if;
  delete from family_private.profile_event_records r
    where r.person_id=input_person and r.profile_event=input_event and r.record_id=input_asset;
end;
$$;

create function public.unlink_family_profile_event_record(input_person uuid,input_event text,input_asset uuid)
returns void language sql security invoker set search_path=''
begin atomic
  select family_private.unlink_family_profile_event_record(input_person,input_event,input_asset);
end;

revoke all on function family_private.link_family_profile_event_record(uuid,text,uuid,jsonb),
  public.link_family_profile_event_record(uuid,text,uuid,jsonb),
  family_private.list_family_profile_event_records(uuid),public.list_family_profile_event_records(uuid),
  family_private.unlink_family_profile_event_record(uuid,text,uuid),
  public.unlink_family_profile_event_record(uuid,text,uuid) from public,anon,authenticated;
grant execute on function family_private.link_family_profile_event_record(uuid,text,uuid,jsonb),
  public.link_family_profile_event_record(uuid,text,uuid,jsonb),
  family_private.list_family_profile_event_records(uuid),public.list_family_profile_event_records(uuid),
  family_private.unlink_family_profile_event_record(uuid,text,uuid),
  public.unlink_family_profile_event_record(uuid,text,uuid) to authenticated;

commit;
