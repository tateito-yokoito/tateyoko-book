begin;

create table family_private.usage_monitor_start (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null default now()
);
insert into family_private.usage_monitor_start default values;

create table family_private.usage_exclusions (
  kind text not null check (kind in ('family','account','order')),
  subject_id uuid not null,
  primary key (kind, subject_id)
);

create table family_private.usage_events (
  family_id uuid not null references public.families(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('story_saved','record_saved','timeline_saved','story_opened','voice_played','photo_opened','video_opened','tree_opened','book_entry')),
  resource_id uuid not null,
  day date not null,
  created_at timestamptz not null default now(),
  received_from_family boolean not null default false,
  primary key (family_id, day, actor_id, kind, resource_id)
);
alter table family_private.usage_events enable row level security;
alter table family_private.usage_exclusions enable row level security;
alter table family_private.usage_monitor_start enable row level security;
revoke all on family_private.usage_events, family_private.usage_exclusions, family_private.usage_monitor_start from public, anon, authenticated;

create function family_private.record_usage_event(input_family uuid, input_kind text, input_source text,
  input_resource uuid, input_person uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  author_id uuid;
  event_kind text := input_kind;
  resource uuid := input_resource;
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
    or public.family_place_access_allowed() is not true
    or family_private.tree_member(input_family,actor) is not true then
    return;
  end if;
  if input_kind in ('tree_opened','book_entry') then
    resource := input_family;
  elsif input_source='record' and input_kind in ('record_saved','media_opened') then
    select a.owner_user_id, case when input_kind='record_saved' then input_kind else a.asset_type || '_opened' end
      into author_id,event_kind
      from public.family_record_assets a
      where a.id=resource and a.family_id=input_family and a.ready and a.removed_at is null
        and (a.owner_user_id=actor or (input_kind='media_opened' and exists(
          select 1 from public.resolve_family_record_context(input_person,resource))));
  elsif input_source='timeline' and input_kind='timeline_saved' then
    select f.created_by into author_id from public.family_person_profile_facts f
      where f.id=resource and f.family_id=input_family and f.created_by=actor and f.removed_at is null;
  elsif input_source='free' and input_kind in ('story_saved','story_opened','voice_played') then
    select s.created_by into author_id from public.family_free_stories s
      where s.id=resource and s.family_id=input_family and public.family_free_story_can_read(s.id)
        and (input_kind<>'story_saved' or s.created_by=actor)
        and (btrim(coalesce(s.body,''))<>'' or exists(select 1 from public.family_free_story_media m where m.story_id=s.id))
        and (input_kind<>'voice_played' or exists(select 1 from public.family_free_story_media m
          where m.story_id=s.id and m.asset_type='audio'));
  elsif input_source='book' and input_kind in ('story_saved','story_opened','voice_played') then
    select coalesce(l.user_id,p.owner_user_id) into author_id
      from public.answers a join public.book_projects p on p.id=a.book_project_id
      left join lateral (select link.user_id from public.user_person_links link
        where link.person_id=a.subject_person_id and link.role='self' order by link.created_at limit 1) l on true
      where a.id=resource and p.family_id=input_family and public.family_ring_can_read_answer(a.id)
        and (input_kind<>'story_saved' or public.family_ring_is_self(a.subject_person_id))
        and (input_kind<>'voice_played' or exists(select 1 from public.media_assets m
          where m.answer_id=a.id and m.asset_type='audio') or exists(select 1 from public.family_ring_story_media m
          where m.answer_id=a.id and m.storage_path ~* '\.(m4a|webm|aac|mp3|wav|ogg)$'));
  else
    return;
  end if;
  if resource is not null and (author_id is not null or input_kind in ('tree_opened','book_entry')) then
    insert into family_private.usage_events(family_id,actor_id,kind,resource_id,day,received_from_family)
      values(input_family,actor,event_kind,resource,(now() at time zone 'Asia/Tokyo')::date,
        input_kind in ('story_opened','voice_played','media_opened') and author_id<>actor)
      on conflict do nothing;
  end if;
end;
$$;

create function public.record_family_usage(input_family uuid, input_kind text, input_source text default null,
  input_resource uuid default null, input_person uuid default null)
returns void language sql security definer set search_path='' as $$
  select family_private.record_usage_event(input_family,input_kind,input_source,input_resource,input_person);
$$;

create function family_private.set_usage_exclusion(input_kind text,input_subject uuid,input_excluded boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or public.get_admin_current_role() is distinct from 'owner' then
    raise exception '管理者の権限が必要です' using errcode='42501';
  end if;
  if input_excluded then
    insert into family_private.usage_exclusions(kind,subject_id) values(input_kind,input_subject) on conflict do nothing;
  else
    delete from family_private.usage_exclusions where kind=input_kind and subject_id=input_subject;
  end if;
end;
$$;

create function public.set_family_usage_exclusion(input_kind text,input_subject uuid,input_excluded boolean)
returns void language sql security definer set search_path='' as $$
  select family_private.set_usage_exclusion(input_kind,input_subject,input_excluded);
$$;

create function family_private.usage_report(input_from date,input_through date,input_grain text,input_include_excluded boolean,
  input_family uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  cutoff date := least(coalesce(input_through,today),today);
  start_at timestamptz := (select started_at from family_private.usage_monitor_start);
  coverage date := (start_at at time zone 'Asia/Tokyo')::date;
  previous_start date := case when input_from is not null then input_from - (cutoff-input_from+1) end;
  grain text := case when input_grain in ('day','week','month') then input_grain else 'week' end;
begin
  if auth.uid() is null or public.get_admin_current_role() is distinct from 'owner' then
    raise exception '管理者の権限が必要です' using errcode='42501';
  end if;
  if input_from>cutoff then raise exception '集計期間を確認してください' using errcode='22023'; end if;

  return (
    with excluded as materialized (
      select * from family_private.usage_exclusions
    ), trees as materialized (
      select f.id, f.name, f.owner_user_id, (f.created_at at time zone 'Asia/Tokyo')::date created,
        exists(select from excluded x where x.kind='family' and x.subject_id=f.id) excluded_family,
        exists(select from excluded x where x.kind='account' and x.subject_id=f.owner_user_id) excluded_account
      from public.families f where (f.created_at at time zone 'Asia/Tokyo')::date<=cutoff
    ), cohort as materialized (
      select * from trees where (input_include_excluded or not (excluded_family or excluded_account)) and (input_family is null or id=input_family)
    ), members as materialized (
      select c.id family_id,c.owner_user_id user_id from cohort c
      union
      select m.family_id,m.user_id from public.family_memberships m join cohort c on c.id=m.family_id
        where (m.accepted_at at time zone 'Asia/Tokyo')::date<=cutoff
        and family_private.joined_household(m.family_id,m.user_id)
        and (input_include_excluded or not exists(select from excluded x where x.kind='account' and x.subject_id=m.user_id))
    ), events as materialized (
      select e.* from family_private.usage_events e join cohort c on c.id=e.family_id
      where e.day<=cutoff and (input_include_excluded or not exists(
        select from excluded x where x.kind='account' and x.subject_id=e.actor_id))
    ), activity as materialized (
      select * from events where kind in ('story_saved','record_saved','timeline_saved','story_opened','voice_played','photo_opened','video_opened')
    ), orders as materialized (
      select p.family_id,p.id project_id,o.id,
        (o.purchased_at at time zone 'Asia/Tokyo')::date paid,
        (w.confirmed_at at time zone 'Asia/Tokyo')::date completed,
        (x.production_started_at at time zone 'Asia/Tokyo')::date production_started
      from public.commerce_orders o join public.book_projects p on p.id=o.book_project_id join cohort c on c.id=p.family_id
      left join public.book_work_manifests w on w.book_project_id=p.id
      left join public.experience_contracts x on x.order_id=o.id
      where o.includes_base_book and o.amount_total>0 and (o.status in ('paid','refund_pending')
        or (o.refunded_at at time zone 'Asia/Tokyo')::date>cutoff)
        and (o.stripe_mode='live' or exists(select from family_private.individual_bank_book_activations b where b.order_id=o.id)
          or (input_include_excluded and o.stripe_mode='test'))
        and (o.purchased_at at time zone 'Asia/Tokyo')::date<=cutoff
        and (input_include_excluded or not exists(select from excluded x
          where (x.kind='order' and x.subject_id=o.id) or (x.kind='account' and x.subject_id=o.purchaser_user_id)))
    ), assets as materialized (
      select a.family_id,a.asset_type,(a.created_at at time zone 'Asia/Tokyo')::date created
      from public.family_record_assets a join cohort c on c.id=a.family_id
      where a.ready and a.removed_at is null and (a.created_at at time zone 'Asia/Tokyo')::date<=cutoff
        and (input_include_excluded or not exists(select from excluded x where x.kind='account' and x.subject_id=a.owner_user_id))
    ), trial as materialized (
      select p.family_id, min((s.created_at at time zone 'Asia/Tokyo')::date) started,
        min(t.completed) completed
      from public.guest_trial_ring_claims g join public.persons p on p.id=g.person_id
      join cohort c on c.id=p.family_id join public.guest_trial_sessions s on s.id=g.session_id
      left join lateral (select case when count(*)=3 then (max(a.saved_at) at time zone 'Asia/Tokyo')::date end completed
        from public.guest_trial_answers a where a.session_id=s.id) t on true
      where input_include_excluded or not exists(select from excluded x where x.kind='account' and x.subject_id=g.user_id)
      group by p.family_id
    ), rows as materialized (
      select c.id,c.name,c.created,(c.excluded_family or c.excluded_account) excluded,
        c.excluded_family,c.excluded_account,c.owner_user_id account_id,
        (select coalesce(nullif(p.display_name,''),'') from public.user_person_links l join public.persons p on p.id=l.person_id
          where l.user_id=c.owner_user_id and p.family_id=c.id and l.role='self' order by l.created_at limit 1) owner,
        (select count(*) from public.persons p where p.family_id=c.id and (p.created_at at time zone 'Asia/Tokyo')::date<=cutoff) people,
        (select count(*) from members m where m.family_id=c.id) participants,
        (select min((m.accepted_at at time zone 'Asia/Tokyo')::date) from public.family_memberships m
          join members e on e.family_id=m.family_id and e.user_id=m.user_id
          where m.family_id=c.id and m.user_id<>c.owner_user_id) participant_since,
        (select count(distinct actor_id) from activity a where a.family_id=c.id and a.day>cutoff-30) active_people,
        (select count(distinct actor_id) from activity a where a.family_id=c.id and a.day>cutoff-60 and a.day<=cutoff-30) prior_active_people,
        (select count(distinct actor_id) from activity a where a.family_id=c.id and (input_from is null or a.day>=input_from)) period_active_people,
        (select count(distinct actor_id) from activity a where a.family_id=c.id and a.day between previous_start and input_from-1) previous_period_people,
        (select count(distinct resource_id) from activity a where a.family_id=c.id and a.kind='story_saved') stories,
        (select count(*) from assets a where a.family_id=c.id and a.asset_type='photo') photos,
        (select count(*) from assets a where a.family_id=c.id and a.asset_type='video') videos,
        (select max(day) from activity a where a.family_id=c.id) last_active,
        greatest((select max(day) from activity a where a.family_id=c.id and a.kind in ('story_saved','record_saved','timeline_saved')),
          (select max(created) from assets a where a.family_id=c.id)) last_record,
        exists(select from activity a where a.family_id=c.id and a.received_from_family) received,
        (select count(distinct actor_id) from activity a where a.family_id=c.id and a.kind in ('story_saved','record_saved','timeline_saved')) contributors,
        exists(select from family_private.household_invites i where i.family_id=c.id and i.include_family
          and (i.created_at at time zone 'Asia/Tokyo')::date<=cutoff
          and (input_include_excluded or not exists(select from excluded x where x.kind='account' and x.subject_id=i.issuer_id))) invited,
        coalesce(t.started<=cutoff,false) trial_started,
        coalesce(t.completed<=cutoff,false) trial_completed,
        o.paid,o.completed,o.production_started,o.id order_id,
        exists(select from excluded x where x.kind='order' and x.subject_id=o.id) excluded_order,
        coalesce(u.used_bytes,0) used_bytes,
        (1073741824::bigint + 4294967296::bigint * family_private.family_storage_paid_books(c.id)) quota_bytes,
        (select min(day) from activity a where a.family_id=c.id) first_active
      from cohort c left join trial t on t.family_id=c.id left join family_private.family_storage_usage u on u.family_id=c.id
      left join lateral (select min(paid) paid,min(completed) filter(where completed<=cutoff) completed,
        min(production_started) filter(where production_started<=cutoff) production_started,
        (array_agg(id order by completed nulls last,paid desc))[1] id from orders o where o.family_id=c.id) o on true
    ), points as (
      select created as day,'trees' as kind from cohort
      union all select o.paid,'books' from orders o
      union all select e.day,e.kind from events e
      union all select min(e.day),'story_added' from events e where e.kind='story_saved'
        group by e.family_id,e.resource_id
      union all select a.created,a.asset_type from assets a
    ), trends as (
      select date_trunc(grain,day::timestamp)::date as day,kind,count(*) as count from points
      where (input_from is null or points.day>=input_from) and points.day<=cutoff group by 1,2
    ), retention as (
      select n days,count(*) eligible,count(*) filter (where exists(select from activity a where a.family_id=r.id
         and a.day>r.first_active and a.day<=r.first_active+n)) returned
      from rows r cross join (values (7),(30)) d(n)
      where r.first_active>coverage and r.created>coverage and r.first_active<=least(cutoff,today-1)-n
        and (input_from is null or r.first_active>=input_from) group by n
    )
    select jsonb_build_object(
      'startedAt',start_at,'through',cutoff,'firstTree',(select min(created) from rows),'accounts',(select count(distinct user_id) from members),
      'metrics',(select jsonb_build_object(
        'total',count(*),'new',count(*) filter(where created>cutoff-30),
        'active',count(*) filter(where active_people>0),'joined',count(*) filter(where participants>1),
        'shared',count(*) filter(where active_people>1),'paid',count(*) filter(where paid is not null),
        'priorTotal',count(*) filter(where created<=cutoff-30),
        'priorNew',count(*) filter(where created>cutoff-60 and created<=cutoff-30),
        'priorActive',count(*) filter(where prior_active_people>0),
        'priorShared',count(*) filter(where prior_active_people>1),
        'priorPaid',count(*) filter(where paid<=cutoff-30),
        'priorJoined',count(*) filter(where participant_since<=cutoff-30),
        'previousTotal',count(*) filter(where created < input_from),
        'previousNew',count(*) filter(where created between previous_start and input_from-1),
        'previousActive',count(*) filter(where previous_period_people>0),'previousShared',count(*) filter(where previous_period_people>1),
        'previousPaid',count(*) filter(where paid < input_from),
        'periodNew',count(*) filter(where input_from is null or created>=input_from),
        'periodPaid',count(*) filter(where input_from is null or paid>=input_from),
        'previousPeriodPaid',count(*) filter(where paid between previous_start and input_from-1),
        'periodActive',count(*) filter(where period_active_people>0),'periodShared',count(*) filter(where period_active_people>1)
      ) from rows),
      'rows',coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('continued',
        exists(select from activity a where a.family_id=r.id and a.day>r.completed)) order by last_active desc nulls last,created desc) from rows r),'[]'),
      'trends',coalesce((select jsonb_agg(to_jsonb(t) order by day,kind) from trends t),'[]'),
      'retention',coalesce((select jsonb_agg(to_jsonb(t) order by days) from retention t),'[]'),
      'history',case when input_family is null then '[]'::jsonb else coalesce((
        select jsonb_agg(to_jsonb(h) order by day desc,kind) from (
          select day,kind,count(*) count from events group by day,kind
          union all select created,'trees',1 from cohort
          union all select (p.created_at at time zone 'Asia/Tokyo')::date,'people',count(*)
            from public.persons p join cohort c on c.id=p.family_id
            where (p.created_at at time zone 'Asia/Tokyo')::date<=cutoff group by 1
          union all select started,'trial_started',1 from trial where started<=cutoff
          union all select completed,'trial_completed',1 from trial where completed<=cutoff
          union all select (m.accepted_at at time zone 'Asia/Tokyo')::date,'joined',count(*)
            from public.family_memberships m join members e using (family_id,user_id)
            where (m.accepted_at at time zone 'Asia/Tokyo')::date<=cutoff group by 1
          union all select paid,'books',count(*) from orders group by paid
          union all select production_started,'production_started',count(*) from orders where production_started<=cutoff group by production_started
          union all select completed,'completed',count(*) from orders where completed<=cutoff group by completed
          union all select (i.created_at at time zone 'Asia/Tokyo')::date,'invited',count(*)
            from family_private.household_invites i join cohort c on c.id=i.family_id
            where i.include_family and (i.created_at at time zone 'Asia/Tokyo')::date<=cutoff
              and (input_include_excluded or not exists(select from excluded x where x.kind='account' and x.subject_id=i.issuer_id)) group by 1
        ) h),'[]') end
    )
  );
end;
$$;

create function public.family_usage_report(input_from date default null,input_through date default null,
  input_grain text default 'week',input_include_excluded boolean default false,input_family uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select family_private.usage_report(input_from,input_through,input_grain,input_include_excluded,input_family);
$$;

revoke all on function family_private.record_usage_event(uuid,text,text,uuid,uuid),
  family_private.set_usage_exclusion(text,uuid,boolean), family_private.usage_report(date,date,text,boolean,uuid),
  public.record_family_usage(uuid,text,text,uuid,uuid),public.set_family_usage_exclusion(text,uuid,boolean),
  public.family_usage_report(date,date,text,boolean,uuid) from public, anon, authenticated;
grant execute on function public.record_family_usage(uuid,text,text,uuid,uuid),public.set_family_usage_exclusion(text,uuid,boolean),
  public.family_usage_report(date,date,text,boolean,uuid) to authenticated;

commit;
