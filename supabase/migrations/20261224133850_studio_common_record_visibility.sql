begin;

alter table book_studio.record_uploads add column deliver_on_release boolean not null default true;

alter table public.family_person_profile_facts
  add column studio_project uuid references book_studio.drafts(project);
create index studio_fact_project on public.family_person_profile_facts(studio_project)
  where studio_project is not null;

-- Set only by the operator gateway, in the transaction that has locked the
-- operator session and its BOOK. The assumed identity remains the recipient.
create function book_studio.record_session(input_project uuid, writing boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from book_studio.operator_sessions s
    join book_studio.drafts d on d.project=s.project and d.account=s.recipient
    join public.admin_users a on a.user_id=s.actor and a.is_active and a.role in ('owner','operator')
    where s.id::text=current_setting('book_studio.record_session', true)
      and s.project=input_project and s.recipient=auth.uid()
      and s.closed is null and s.expires>now()
      and (not writing or (s.mode='studio' and d.stage='editing'))
      and d.stage in ('editing','ready')
  );
$$;

create function book_studio.record_visible(input_asset uuid, writing boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from book_studio.record_uploads u
    where u.asset_id=input_asset and book_studio.record_session(u.project,writing)
  );
$$;

create function book_studio.fact_visible(input_project uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select input_project is null
    or exists(select from book_studio.drafts d where d.project=input_project and d.stage='released')
    or book_studio.record_session(input_project);
$$;

revoke all on function book_studio.record_session(uuid,boolean),
  book_studio.record_visible(uuid,boolean),book_studio.fact_visible(uuid) from public,anon,authenticated;
grant execute on function book_studio.record_visible(uuid,boolean),
  book_studio.fact_visible(uuid) to authenticated;

alter policy hide_studio_pending_records on public.family_record_assets
  using (not studio_pending or book_studio.record_visible(id))
  with check (not studio_pending or book_studio.record_visible(id,true));

create policy studio_fact_visibility on public.family_person_profile_facts
  as restrictive for all to authenticated using (book_studio.fact_visible(studio_project))
  with check (book_studio.fact_visible(studio_project));

create or replace function book_studio.guard_record_handoff() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.studio_pending
    and new.owner_user_id=old.owner_user_id and new.family_id=old.family_id and new.id=old.id
    and book_studio.record_visible(old.id,true) then
    return new;
  end if;
  if not new.studio_pending and new.ready and exists (
    select from book_studio.record_uploads u
    join book_studio.drafts d on d.project=u.project and d.stage='released'
    where u.asset_id=old.id and u.verified_at is not null and d.account=old.owner_user_id
  ) then
    return new;
  end if;
  raise insufficient_privilege;
end;
$$;

create function book_studio.guard_fact_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare active_project uuid;
begin
  select s.project into active_project from book_studio.operator_sessions s
  where s.id::text=current_setting('book_studio.record_session', true);
  if tg_op='INSERT' and active_project is not null then
    if not book_studio.record_session(active_project,true) or not exists (
      select from book_studio.drafts d join public.book_projects p on p.id=d.project
      where d.project=active_project and d.account=new.created_by and d.subject=new.person_id
        and p.family_id=new.family_id
    ) then raise insufficient_privilege; end if;
    new.studio_project:=active_project;
  elsif tg_op<>'INSERT' then
    if old.studio_project is not null and not exists(
      select from book_studio.drafts d where d.project=old.studio_project and d.stage='released'
    ) and not book_studio.record_session(old.studio_project,true) then raise insufficient_privilege; end if;
    if tg_op='DELETE' then return old; end if;
    if new.studio_project is distinct from old.studio_project then raise insufficient_privilege; end if;
  elsif new.studio_project is not null then
    raise insufficient_privilege;
  end if;
  return new;
end;
$$;
revoke all on function book_studio.guard_fact_write() from public,anon,authenticated;
create trigger a_studio_fact_write before insert or update or delete on public.family_person_profile_facts
for each row execute function book_studio.guard_fact_write();

create table book_studio.record_adjustments (
  path text primary key,
  asset_id uuid not null references book_studio.record_uploads(asset_id) on delete cascade,
  actor uuid not null references auth.users(id),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  expected_size bigint not null check (expected_size>0 and expected_size<=30000000),
  verified_at timestamptz
);
alter table book_studio.record_adjustments enable row level security;
revoke all on book_studio.record_adjustments from public,anon,authenticated;

-- Keep the existing read, media-resolution, and publication rules as the
-- canonical paths. Add the pending guard at the shared read boundaries.
do $studio$
declare definition text; boundary text; predicates text;
begin
  select pg_get_functiondef('family_private.read_family_record_context(uuid,uuid)'::regprocedure) into definition;
  boundary:='and (input_asset is null or a.id=input_asset)';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected family record read definition'; end if;
  execute replace(definition,boundary,boundary||
    ' and (not a.studio_pending or book_studio.record_visible(a.id))');

  select pg_get_functiondef('public.list_family_timeline_with_people(uuid)'::regprocedure) into definition;
  boundary:='where f.collaborative and f.removed_at is null';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected timeline read definition'; end if;
  execute replace(definition,boundary,boundary||' and book_studio.fact_visible(f.studio_project)');

  select pg_get_functiondef('public.family_shared_record_visible(text,uuid)'::regprocedure) into definition;
  boundary:='f.removed_at is null';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected shared fact read definition'; end if;
  execute replace(definition,boundary,boundary||' and book_studio.fact_visible(f.studio_project)');

  select pg_get_functiondef('family_private.family_collaborative_timeline_attachment_allows(uuid)'::regprocedure) into definition;
  boundary:='f.removed_at is not null or not (';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected timeline attachment definition'; end if;
  execute replace(definition,boundary,
    'f.removed_at is not null or not book_studio.fact_visible(f.studio_project) or not (');

  select pg_get_functiondef('public.family_record_asset_sharing_settings(uuid)'::regprocedure) into definition;
  boundary:='and a.ready';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected record audience definition'; end if;
  execute replace(definition,boundary,boundary||' and (not a.studio_pending or book_studio.record_visible(a.id))');

  select pg_get_functiondef('public.apply_family_record_shelf_scope(uuid,uuid,text,uuid[],boolean)'::regprocedure) into definition;
  if strpos(definition,boundary)=0 then raise exception 'Unexpected record audience write definition'; end if;
  execute replace(definition,boundary,boundary||' and (not a.studio_pending or book_studio.record_visible(a.id,true))');

  select pg_get_functiondef('family_private.guard_new_timeline_publication()'::regprocedure) into definition;
  boundary:='if auth.uid() is not null';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected publication guard'; end if;
  execute replace(definition,boundary,boundary||' and not book_studio.record_session(new.studio_project,true)');

  select pg_get_functiondef('family_private.guard_record_timeline_shortcut()'::regprocedure) into definition;
  boundary:='if new.timeline_person_id is not null';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected timeline shortcut guard'; end if;
  execute replace(definition,boundary,boundary||' and not (new.studio_pending and book_studio.record_visible(new.id,true))');

  select pg_get_functiondef('book_studio.can_upload_record(text)'::regprocedure) into definition;
  boundary:='select exists (';
  if strpos(definition,boundary)=0 then raise exception 'Unexpected studio upload policy'; end if;
  execute replace(definition,boundary,
    'select exists (
      select from book_studio.record_adjustments j
      join book_studio.record_uploads u on u.asset_id=j.asset_id
      join public.family_record_assets a on a.id=u.asset_id and a.studio_pending and a.removed_at is null
      join book_studio.drafts d on d.project=u.project and d.stage=''editing'' and d.account=a.owner_user_id
      join public.admin_users admin on admin.user_id=j.actor and admin.is_active and admin.role in (''owner'',''operator'')
      join book_studio.operator_sessions s on s.actor=j.actor and s.project=d.project and s.recipient=d.account
      where j.actor=auth.uid() and j.path=input_path and j.verified_at is null
        and s.mode=''studio'' and s.closed is null and s.expires>now()
    ) or exists (');

  select pg_get_functiondef('book_studio.handoff_records()'::regprocedure) into definition;
  boundary:='and u.verified_at is not null';
  -- Archived studio edits stay archived. Uploads reserved but never saved
  -- through the common form are excluded, while previous intake uploads
  -- keep their existing handoff behavior.
  predicates:=' and a.removed_at is null and (a.ready or u.deliver_on_release)';
  definition:=replace(definition,'and u.asset_id=a.id '||boundary,'and u.asset_id=a.id '||boundary||predicates);
  definition:=replace(definition,'and a.studio_pending) then','and a.studio_pending'||predicates||') then');
  definition:=replace(definition,'values(published,''private'',''{}'');','values(published,''private'',''{}'') on conflict(asset_id) do nothing;');
  definition:=replace(definition,'values(published,new.subject);','values(published,new.subject) on conflict do nothing;');
  if strpos(definition,'u.deliver_on_release')=0 then raise exception 'Unexpected record handoff'; end if;
  execute definition;
end;
$studio$;

commit;
