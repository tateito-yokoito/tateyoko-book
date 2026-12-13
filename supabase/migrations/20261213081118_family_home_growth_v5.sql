begin;

create table family_private.home_first_saves (
  kind text not null check (kind in ('story','memory','timeline_media')),
  entity_id uuid not null,
  saved_at timestamptz not null default statement_timestamp(),
  actor_id uuid,
  primary key (kind,entity_id)
);
create table family_private.home_activity_reads (
  family_id uuid not null references public.families(id) on delete cascade,
  viewer_id uuid not null references auth.users(id) on delete cascade,
  entry_key text not null,
  primary key (family_id,viewer_id,entry_key)
);
alter table family_private.home_first_saves enable row level security;
alter table family_private.home_activity_reads enable row level security;
revoke all on family_private.home_first_saves,family_private.home_activity_reads from public,anon,authenticated;

-- Capture the first completed save. Edits, audience changes and retries preserve it.
create function family_private.capture_home_first_save()
returns trigger language plpgsql security definer set search_path='' as $$
declare event_kind text := tg_argv[0]; target uuid := new.id;
begin
  if event_kind='story' then
    if tg_table_name='family_free_story_media' then
      target:=new.story_id;
      if tg_op <> 'INSERT' then return new; end if;
      if exists(select from public.family_free_story_media m where m.story_id=target and m.id<>new.id)
        or exists(select from public.family_free_stories s where s.id=target and
          nullif(btrim(coalesce(nullif(s.body,''),nullif(s.transcript_raw,''))), '') is not null)
      then return new; end if;
    else
      if nullif(btrim(coalesce(nullif(new.body,''),nullif(new.transcript_raw,''))), '') is null then return new; end if;
      if tg_op='UPDATE' and (nullif(btrim(coalesce(nullif(old.body,''),nullif(old.transcript_raw,''))), '') is not null
        or exists(select from public.family_free_story_media m where m.story_id=target)) then return new; end if;
    end if;
  else
    if not new.ready then return new; end if;
    if tg_op='UPDATE' and old.ready then return new; end if;
  end if;
  insert into family_private.home_first_saves(kind,entity_id,actor_id)
  values(event_kind,target,auth.uid()) on conflict do nothing;
  return new;
end;
$$;
create trigger home_first_free_story after insert or update of body,transcript_raw on public.family_free_stories
  for each row execute function family_private.capture_home_first_save('story');
create trigger home_first_free_story_media after insert on public.family_free_story_media
  for each row execute function family_private.capture_home_first_save('story');
create trigger home_first_memory after insert or update of ready on public.family_record_assets
  for each row execute function family_private.capture_home_first_save('memory');
create trigger home_first_timeline_media after insert or update of ready on public.family_timeline_photos
  for each row execute function family_private.capture_home_first_save('timeline_media');

-- The invoker assembles record sources under the same RLS as their destination.
-- Private metadata helpers are deliberately confined to member, source and receipt lookups.
create function family_private.home_tree_members(input_family uuid)
returns table(account_id uuid,entry_id uuid,person_id uuid,joined_at timestamptz,owner boolean,family_actor boolean)
language sql stable security definer set search_path='' as $$
  select candidates.account_id,candidates.entry_id,candidates.person_id,candidates.joined_at,candidates.owner,
    not exists(select from public.admin_users staff where staff.user_id=candidates.account_id and staff.is_active)
  from (
    select f.owner_user_id account_id,f.id entry_id,null::uuid person_id,f.created_at joined_at,true owner
    from public.families f where f.id=input_family
    union all
    (select distinct on (m.user_id) m.user_id,m.id,m.person_id,m.accepted_at,false
    from public.family_memberships m join public.families f on f.id=m.family_id
    where m.family_id=input_family and m.status='active' and m.accepted_at is not null
      and m.revoked_at is null and m.user_id<>f.owner_user_id
    order by m.user_id,m.accepted_at,m.id)
  ) candidates
  join auth.users u on u.id=candidates.account_id
    and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  where family_private.record_shelf_member(input_family) and public.family_place_access_allowed();
$$;

create function family_private.home_active_people(input_family uuid)
returns table(person_id uuid,name text,added_at timestamptz,author_id uuid)
language sql stable security definer set search_path='' as $$
  select p.id, v.row->>'display_name', coalesce(c.registered_at,p.created_at), c.registered_by
  from public.read_family_tree_people(input_family) v(row)
  join public.persons p on p.id=(v.row->>'id')::uuid and p.family_id=input_family
  left join family_private.tree_contributors c on c.person_id=p.id
  where family_private.record_shelf_member(input_family) and public.family_place_access_allowed();
$$;

create function family_private.home_memory_rows(input_family uuid)
returns table(entity_id uuid,person_id uuid,title text,created_at timestamptz,owner_id uuid)
language sql stable security definer set search_path='' as $$
  select distinct on (a.id) a.id, p.person_id, nullif(a.title,''), a.created_at,a.owner_user_id
  from family_private.home_active_people(input_family) p
  cross join lateral family_private.read_family_record_context(p.person_id) a
  where a.family_id=input_family and a.ready and a.removed_at is null
  order by a.id,(a.timeline_person_id=p.person_id) desc nulls last,p.person_id;
$$;

create function family_private.home_actor_people(input_family uuid)
returns table(account_id uuid,person_id uuid)
language sql stable security definer set search_path='' as $$
  select distinct on (m.account_id) m.account_id,p.person_id
  from family_private.home_tree_members(input_family) m
  join public.user_person_links l on l.user_id=m.account_id and l.role='self'
  join family_private.home_active_people(input_family) p on p.person_id=l.person_id
  order by m.account_id,(p.person_id=m.person_id) desc nulls last,p.person_id;
$$;

create function family_private.home_save_times(input_kind text,input_ids uuid[])
returns table(entity_id uuid,saved_at timestamptz,actor_id uuid)
language sql stable security definer set search_path='' as $$
  select s.entity_id,s.saved_at,s.actor_id from family_private.home_first_saves s
  where s.kind=input_kind and s.entity_id=any(input_ids);
$$;

create function family_private.home_read_keys(input_family uuid)
returns setof text language sql stable security definer set search_path='' as $$
  select entry_key from family_private.home_activity_reads
  where family_id=input_family and viewer_id=auth.uid() and family_private.record_shelf_member(input_family);
$$;

-- Archive or reissue may change the visible Web BOOK link. The work's first
-- publication time remains stable and is returned only for currently readable works.
create function family_private.home_completed_books(input_family uuid)
returns table(book_project_id uuid,public_id text,title text,person_id uuid,
  first_publication timestamptz,author_id uuid)
language sql stable security definer set search_path='' as $$
  select distinct on (b.book_project_id) b.book_project_id,b.public_id,b.title,p.person_id,
    first.published_at,coalesce(work.confirmed_by,first.created_by)
  from family_private.home_active_people(input_family) p
  cross join lateral public.list_contextual_family_place_person_books(p.person_id) b
  join public.book_projects project on project.id=b.book_project_id and project.family_id=input_family
  left join public.book_work_manifests work on work.book_project_id=b.book_project_id
  cross join lateral (
    select v.published_at,v.created_by from public.voice_publications v
    where v.book_project_id=b.book_project_id and v.published_at is not null
    order by v.published_at,v.id limit 1
  ) first
  order by b.book_project_id,b.published_at desc nulls last,b.publication_id;
$$;

create function public.family_home_growth(input_family uuid)
returns jsonb language sql security invoker set search_path=''
begin atomic
  with members as materialized (select * from family_private.home_tree_members(input_family)),
  people as materialized (select * from family_private.home_active_people(input_family)),
  actors as materialized (
    select a.account_id,a.person_id,p.name from family_private.home_actor_people(input_family) a
    join people p on p.person_id=a.person_id
  ), links as materialized (
    select r.person_a_id as parent,r.person_b_id as child,r.created_at as at
    from public.family_person_relations r join people p on p.person_id=r.person_a_id
    join people c on c.person_id=r.person_b_id
    where r.family_id=input_family and r.relation_type='parent_child' and r.archived_at is null
  ), books as materialized (
    select * from family_private.home_completed_books(input_family)
  ), events as materialized (
    select distinct on (id) id,person_id,label,created_by,created_at
    from (
      select f.id,f.person_id,f.label,f.created_by,f.created_at,0 priority
      from public.family_person_profile_facts f join people p on p.person_id=f.person_id
      where f.family_id=input_family and f.removed_at is null
      union all
      select (x.item->>'id')::uuid,p.person_id,x.item->>'label',
        (x.item->>'created_by')::uuid,(x.item->>'created_at')::timestamptz,1
      from people p cross join lateral public.list_family_timeline_with_people(p.person_id) x(item)
    ) allowed order by id,priority,person_id
  ), free_stories as materialized (
    select s.id,s.person_id,s.question_text,s.created_by,s.created_at
    from public.family_free_stories s join people p on p.person_id=s.person_id
    where s.family_id=input_family and (
      coalesce(nullif(btrim(s.body),''),nullif(btrim(s.transcript_raw),'')) is not null
      or exists(select from public.family_free_story_media m where m.story_id=s.id))
  ), visible_editions as materialized (
    select e.answer_id,e.body from people p cross join lateral public.family_ring_edited_stories(p.person_id) e
  ), published_answers as materialized (
    select a.id,a.subject_person_id person_id,q.question_text_snapshot title,a.user_id author_id,
      case when a.user_question_id is not null then greatest(a.created_at,q.answered_at) else a.created_at end as at
    from public.answers a join people p on p.person_id=a.subject_person_id
    left join public.book_projects project on project.id=a.book_project_id
      and project.subject_person_id=a.subject_person_id and project.family_id=input_family
      and project.status='active' and project.access_status in ('paid','gifted','legacy')
    left join books b on b.book_project_id=a.book_project_id and b.person_id=a.subject_person_id
    left join public.user_questions q on q.id=a.user_question_id and q.book_project_id=a.book_project_id
    left join visible_editions edition on edition.answer_id=a.id
    where (project.id is not null or b.book_project_id is not null)
      and public.family_ring_can_read_answer(a.id)
      and (not coalesce(a.answer_personal_only,false) or public.family_ring_is_self(a.subject_person_id))
      and (q.status='answered' or q.answered_at is not null or
        (b.book_project_id is not null and a.user_question_id is null and a.question_id is not null))
      and (coalesce(nullif(btrim(edition.body),''),nullif(btrim(a.transcript_edited),''),
        nullif(btrim(a.transcript_readable),''),nullif(btrim(a.transcript_clean),'')) is not null
        or exists(select from public.media_assets m where m.answer_id=a.id)
        or exists(select from public.family_ring_story_media m where m.answer_id=a.id)
        or exists(select from public.video_stories v where v.source_answer_id=a.id and v.status='ready'))
      and (edition.answer_id is not null or not exists(
        select from public.family_ring_mirrored_answers(array(select id from free_stories)) m where m.answer_id=a.id))
  ), memories as materialized (select * from family_private.home_memory_rows(input_family)),
  legacy_media as materialized (
    select m.id,m.person_id,coalesce(m.fact_id::text,m.profile_event) event_id,m.caption,m.created_by,m.created_at
    from public.family_timeline_photos m join people p on p.person_id=m.person_id
    where m.family_id=input_family and m.ready and m.record_asset_id is null
      and (m.profile_event in ('birth-year','death-year') or exists(select from events e where e.id=m.fact_id))
  ), source as materialized (
    select 'people' metric,'person' kind,p.person_id id,p.person_id,p.added_at at,p.author_id,
      null::text title,null::text target,p.author_id is not null show_event from people p
    union all select 'participants','participant',m.entry_id,coalesce(a.person_id,p.person_id),m.joined_at,m.account_id,
      null,null,not m.owner from members m left join actors a on a.account_id=m.account_id
      left join people p on p.person_id=m.person_id
    union all select 'stories','story',s.id,s.person_id,coalesce(t.saved_at,s.created_at),
      coalesce(t.actor_id,s.created_by),s.question_text,null,true from free_stories s
      left join family_private.home_save_times('story',array(select id from free_stories)) t on t.entity_id=s.id
    union all select 'stories','story',a.id,a.person_id,a.at,a.author_id,a.title,null,true from published_answers a
    union all select 'memories','memory',m.entity_id,m.person_id,coalesce(t.saved_at,m.created_at),
      coalesce(t.actor_id,m.owner_id),m.title,null,true from memories m
      left join family_private.home_save_times('memory',array(select entity_id from memories)) t on t.entity_id=m.entity_id
    union all select 'memories','memory',m.id,m.person_id,coalesce(t.saved_at,m.created_at),
      coalesce(t.actor_id,m.created_by),m.caption,m.event_id,true from legacy_media m
      left join family_private.home_save_times('timeline_media',array(select id from legacy_media)) t on t.entity_id=m.id
    union all select 'books','book',b.book_project_id,b.person_id,b.first_publication,b.author_id,b.title,b.public_id,true from books b
    union all select null,'event',e.id,e.person_id,e.created_at,e.created_by,e.label,e.id::text,true from events e
  ), recent as (
    select s.*, s.kind||':'||s.id::text entry_key,a.name actor_name,a.person_id actor_person_id,p.name subject_name
    from source s left join actors a on a.account_id=s.author_id left join people p on p.person_id=s.person_id
    where s.show_event and s.at>now()-interval '30 days' and s.at<=now()
      and (s.kind='book' or exists(select from members m where m.account_id=s.author_id and m.family_actor))
  )
  select case when not exists(select from members where account_id=auth.uid()) then null else jsonb_build_object(
    'asOf',now(),
    'stats',coalesce((select jsonb_object_agg(metric,jsonb_build_object('total',total,'increase',increase))
      from (select metric,count(*) total,count(*) filter(where at>now()-interval '30 days' and at<=now()) increase
        from source where metric is not null group by metric) totals),'{}'::jsonb),
    'graph',jsonb_build_object(
      'people',coalesce((select jsonb_agg(jsonb_build_object('id',person_id,'at',added_at)) from people),'[]'::jsonb),
      'links',coalesce((select jsonb_agg(to_jsonb(links)) from links),'[]'::jsonb)),
    'news',coalesce((select jsonb_agg(jsonb_build_object('key',r.entry_key,'kind',r.kind,'id',r.id,'at',r.at,
      'person_id',r.person_id,'title',r.title,'target',r.target,'subject_name',r.subject_name,
      'actor_name',r.actor_name,'actor_person_id',r.actor_person_id,
      'unread',r.author_id is distinct from auth.uid() and seen.key is null) order by r.at desc,r.entry_key)
      from recent r left join family_private.home_read_keys(input_family) seen(key) on seen.key=r.entry_key),'[]'::jsonb)
  ) end;
end;

create function family_private.home_save_receipt(input_family uuid,input_keys text[])
returns void language sql security definer set search_path=''
as $$
  insert into family_private.home_activity_reads(family_id,viewer_id,entry_key)
  select input_family,auth.uid(),key from unnest(input_keys) key
  where family_private.record_shelf_member(input_family) and public.family_place_access_allowed()
    and key ~ '^(person|participant|story|memory|event|book):[0-9a-f-]{36}$'
  on conflict do nothing;
$$;

create function public.confirm_family_home_activity(input_family uuid,input_keys text[])
returns jsonb language sql security invoker set search_path=''
begin atomic
  with visible as (
    select item->>'key' entry from jsonb_array_elements(public.family_home_growth(input_family)->'news') item
    where item->>'key'=any(input_keys) and cardinality(input_keys) between 1 and 200
  ), keys as (select coalesce(array_agg(entry),'{}') entries from visible)
  select jsonb_build_object('keys',keys.entries)
  from keys cross join lateral family_private.home_save_receipt(input_family,keys.entries);
end;

revoke all on function family_private.capture_home_first_save(),
  family_private.home_tree_members(uuid),family_private.home_active_people(uuid),family_private.home_memory_rows(uuid),
  family_private.home_actor_people(uuid),family_private.home_save_times(text,uuid[]),family_private.home_read_keys(uuid),
  family_private.home_save_receipt(uuid,text[]),family_private.home_completed_books(uuid),public.family_home_growth(uuid),public.confirm_family_home_activity(uuid,text[])
from public,anon,authenticated;
grant execute on function family_private.home_tree_members(uuid),family_private.home_active_people(uuid),
  family_private.home_memory_rows(uuid),family_private.home_actor_people(uuid),family_private.home_save_times(text,uuid[]),
  family_private.home_read_keys(uuid),family_private.home_save_receipt(uuid,text[]),family_private.home_completed_books(uuid),public.family_home_growth(uuid),
  public.confirm_family_home_activity(uuid,text[]) to authenticated;

commit;
