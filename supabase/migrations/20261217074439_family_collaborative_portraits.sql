begin;

create table family_private.profile_portrait_control (
  person_id uuid primary key references public.persons(id) on delete cascade,
  protected boolean not null
);
create table family_private.profile_portrait_proposals (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.persons(id) on delete cascade,
  proposer uuid not null references auth.users(id) on delete cascade,
  proposer_name text not null,
  crop_path text not null,
  source_path text not null,
  base_crop text,
  created_at timestamptz not null default now(),
  unique (person_id, proposer)
);
create index profile_portrait_proposal_crop on family_private.profile_portrait_proposals(crop_path);
create index profile_portrait_proposal_source on family_private.profile_portrait_proposals(source_path);
create table family_private.profile_portrait_history (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.persons(id) on delete cascade,
  actor_name text not null,
  action text not null check (action in ('changed','approved','delegated','protected')),
  proposed_by text,
  created_at timestamptz not null default now()
);
create index profile_portrait_history_person on family_private.profile_portrait_history(person_id,id desc);
alter table family_private.profile_portrait_control enable row level security;
alter table family_private.profile_portrait_proposals enable row level security;
alter table family_private.profile_portrait_history enable row level security;
revoke all on family_private.profile_portrait_control, family_private.profile_portrait_proposals,
  family_private.profile_portrait_history from public,anon,authenticated;

-- Older portraits already carry their uploader's account in the object path.
create function family_private.profile_portrait_protected(p public.persons)
returns boolean language sql stable set search_path='' as $$
  select exists(select from public.user_person_links where person_id=p.id and role='self')
    and coalesce((select protected from family_private.profile_portrait_control where person_id=p.id),
    exists(select from public.user_person_links l where l.person_id=p.id and l.role='self'
      and l.user_id::text=split_part(p.portrait_storage_path,'/',1)));
$$;

create function family_private.profile_portrait_mode(p public.persons, actor uuid)
returns text language sql stable set search_path='' as $$
  select case
    when not family_private.tree_member(p.family_id,actor)
      or exists(select from family_private.person_dispositions d where d.person_id=p.id) then 'none'
    when exists(select from public.user_person_links l where l.person_id=p.id and l.role='self' and l.user_id=actor) then 'self'
    when (not exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
          and exists(select from public.families f where f.id=p.family_id and f.owner_user_id=actor))
      or exists(
        select from family_private.sharing_groups g
        join family_private.sharing_group_members me on me.group_id=g.id and me.user_id=actor
        where g.family_id=p.family_id and (
          exists(select from family_private.sharing_group_members member
            join public.user_person_links l on l.user_id=member.user_id and l.person_id=p.id and l.role='self'
            where member.group_id=g.id and family_private.tree_member(p.family_id,member.user_id))
          or (not exists(select from public.user_person_links l where l.person_id=p.id and l.role='self')
            and exists(select from family_private.sharing_group_display_people dp where dp.group_id=g.id and dp.person_id=p.id))
        )
      ) then case when family_private.profile_portrait_protected(p) then 'propose' else 'family' end
    else 'none' end;
$$;

create function family_private.profile_portrait_actor_name(tree uuid, actor uuid)
returns text language sql stable set search_path='' as $$
  select coalesce(
    (select nullif(p.display_name,'') from public.persons p
      join public.user_person_links l on l.person_id=p.id and l.role='self' and l.user_id=actor
      where p.family_id=tree order by l.created_at,l.id limit 1),
    (select nullif(display_name,'') from public.profiles where id=actor),
    '家族の参加者');
$$;

create function family_private.profile_portrait_upload_allowed(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and public.family_place_access_allowed()
    and split_part(input_path,'/',1)=auth.uid()::text
    and exists(select from public.persons p
      where p.id=case when split_part(input_path,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then split_part(input_path,'/',2)::uuid end
        and public.family_tree_person_visible(p.id)
        and family_private.profile_portrait_mode(p,auth.uid())<>'none');
$$;

create function family_private.profile_portrait_proposal_readable(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and public.family_place_access_allowed() and exists(
    select from family_private.profile_portrait_proposals x
    join public.persons p on p.id=x.person_id
    where x.crop_path=input_path and public.family_tree_person_visible(p.id)
      and (public.family_ring_is_self(p.id)
        or (x.proposer=auth.uid() and family_private.profile_portrait_mode(p,auth.uid())<>'none')));
$$;

create function family_private.profile_portrait_proposal_reserved(input_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from family_private.profile_portrait_proposals x
    where x.crop_path=input_path or x.source_path=input_path);
$$;

create policy collaborative_portrait_upload on storage.objects for insert to authenticated
with check (bucket_id='family-person-portraits' and family_private.profile_portrait_upload_allowed(name));
create policy collaborative_portrait_proposal_read on storage.objects for select to authenticated
using (bucket_id='family-person-portraits' and family_private.profile_portrait_proposal_readable(name)
  and not storage.allow_any_operation(array['object.sign','object.sign_many']));
-- Proposals must remain available until approved, rejected or superseded.
create policy collaborative_portrait_proposal_no_discard on storage.objects as restrictive for delete to authenticated
using (bucket_id<>'family-person-portraits' or not family_private.profile_portrait_proposal_reserved(name));
create policy collaborative_portrait_proposal_no_replace on storage.objects as restrictive for update to authenticated
using (bucket_id<>'family-person-portraits' or not family_private.profile_portrait_proposal_reserved(name))
with check (bucket_id<>'family-person-portraits' or not family_private.profile_portrait_proposal_reserved(name));

create function family_private.record_profile_portrait_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); mode text; proposed text;
begin
  if actor is null or (new.portrait_storage_path,new.portrait_source_storage_path)
    is not distinct from (old.portrait_storage_path,old.portrait_source_storage_path) then return new; end if;
  mode:=family_private.profile_portrait_mode(old,actor);
  if mode not in ('self','family') then raise insufficient_privilege; end if;
  if mode='self' then
    select proposer_name into proposed from family_private.profile_portrait_proposals
      where person_id=old.id and crop_path=new.portrait_storage_path;
    insert into family_private.profile_portrait_control values(old.id,new.portrait_storage_path is not null)
      on conflict (person_id) do update set protected=excluded.protected;
  end if;
  insert into family_private.profile_portrait_history(person_id,actor_name,action,proposed_by)
  values(old.id,family_private.profile_portrait_actor_name(old.family_id,actor),
    case when proposed is null then 'changed' else 'approved' end,proposed);
  delete from family_private.profile_portrait_proposals where person_id=old.id;
  return new;
end;
$$;
create trigger log_collaborative_portrait after update of portrait_storage_path,portrait_source_storage_path on public.persons
for each row execute function family_private.record_profile_portrait_change();

create function public.get_family_profile_portrait(input_person uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.persons; mode text;
begin
  if not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person) then
    raise insufficient_privilege;
  end if;
  select * into strict p from public.persons where id=input_person;
  mode:=family_private.profile_portrait_mode(p,auth.uid());
  return jsonb_build_object('mode',mode,
    'protected',mode<>'none' and family_private.profile_portrait_protected(p),
    'proposals',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (select pr.id,pr.proposer_name,pr.crop_path,pr.created_at
        from family_private.profile_portrait_proposals pr
        where pr.person_id=p.id and (mode='self' or (mode<>'none' and pr.proposer=auth.uid()))) x), '[]'),
    'history',coalesce((
      select jsonb_agg(to_jsonb(x) order by x.id desc)
      from (select h.id,h.actor_name,h.action,h.proposed_by,h.created_at
        from family_private.profile_portrait_history h where h.person_id=p.id
          and mode<>'none' and family_private.basic_profile_row_readable(p.id)
        order by h.id desc limit 30) x),'[]'));
end;
$$;

create function public.change_family_profile_portrait(input_person uuid,input_action text,
  input_crop text default null,input_source text default null,input_proposal uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons; mode text; actor uuid:=auth.uid(); path text; x family_private.profile_portrait_proposals;
begin
  if actor is null or not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person)
    then raise insufficient_privilege; end if;
  select * into strict p from public.persons where id=input_person for update;
  mode:=family_private.profile_portrait_mode(p,actor);
  if input_action in ('save','propose') then
    if (input_action='propose' and mode<>'propose') or (input_action='save' and mode not in ('family','self')) then
      raise exception '写真の変更方法が変わりました。ページを開き直してください。' using errcode='PT409';
    end if;
    foreach path in array array[input_crop,input_source] loop
      if path is null or split_part(path,'/',1)<>actor::text or split_part(path,'/',2)<>p.id::text
        then raise insufficient_privilege; end if;
      perform family_private.lock_family_media_reference('family-person-portraits',path);
      if not exists(select from storage.objects o where o.bucket_id='family-person-portraits' and o.name=path)
        then raise exception '写真が見つかりません。もう一度選んでください。' using errcode='PT409'; end if;
    end loop;
    if input_action='save' then
      update public.persons set portrait_storage_path=input_crop,portrait_source_storage_path=input_source where id=p.id;
    else
      insert into family_private.profile_portrait_proposals(person_id,proposer,proposer_name,crop_path,source_path,base_crop)
      values(p.id,actor,family_private.profile_portrait_actor_name(p.family_id,actor),input_crop,input_source,p.portrait_storage_path)
      on conflict (person_id,proposer) do update set crop_path=excluded.crop_path,source_path=excluded.source_path,
        base_crop=excluded.base_crop,proposer_name=excluded.proposer_name,created_at=now();
    end if;
  elsif input_action in ('approve','reject','withdraw') then
    select * into x from family_private.profile_portrait_proposals where id=input_proposal and person_id=p.id;
    if x.id is null or (input_action='withdraw' and x.proposer<>actor)
      or (input_action<>'withdraw' and mode<>'self') then raise insufficient_privilege; end if;
    if input_action='approve' then
      if x.base_crop is distinct from p.portrait_storage_path
        or family_private.profile_portrait_mode(p,x.proposer)='none' then
        raise exception 'この提案はもう承認できません。' using errcode='PT409';
      end if;
      update public.persons set portrait_storage_path=x.crop_path,portrait_source_storage_path=x.source_path where id=p.id;
    else
      delete from family_private.profile_portrait_proposals where id=x.id;
    end if;
  elsif input_action in ('delegate','protect') then
    if mode<>'self' or p.portrait_storage_path is null then raise insufficient_privilege; end if;
    if family_private.profile_portrait_protected(p) is distinct from (input_action='protect') then
      insert into family_private.profile_portrait_control values(p.id,input_action='protect')
        on conflict(person_id) do update set protected=excluded.protected;
      insert into family_private.profile_portrait_history(person_id,actor_name,action)
        values(p.id,family_private.profile_portrait_actor_name(p.family_id,actor),
          case input_action when 'delegate' then 'delegated' else 'protected' end);
    end if;
  else raise invalid_parameter_value;
  end if;
end;
$$;

-- Preserve the regular upload lease and let the existing sweeper pick up a
-- proposal's files once nothing references them.
do $migration$
declare original text;
begin
  select pg_get_functiondef('family_private.family_storage_sweep_eligible(text,text,uuid,text)'::regprocedure) into original;
  if position('when ''family-person-portraits'' then not exists' in original)=0 then raise exception 'Unexpected portrait sweep rule'; end if;
  execute replace(original, 'when ''family-person-portraits'' then not exists',
    'when ''family-person-portraits'' then not exists(select from family_private.profile_portrait_proposals pr where pr.crop_path=input_path or pr.source_path=input_path) and not exists');
end;
$migration$;

revoke all on function family_private.profile_portrait_protected(public.persons), family_private.profile_portrait_mode(public.persons,uuid),
  family_private.profile_portrait_actor_name(uuid,uuid), family_private.record_profile_portrait_change(),
  family_private.profile_portrait_upload_allowed(text), family_private.profile_portrait_proposal_readable(text),family_private.profile_portrait_proposal_reserved(text),
  public.get_family_profile_portrait(uuid), public.change_family_profile_portrait(uuid,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function family_private.profile_portrait_upload_allowed(text),
  family_private.profile_portrait_proposal_readable(text),family_private.profile_portrait_proposal_reserved(text),public.get_family_profile_portrait(uuid),
  public.change_family_profile_portrait(uuid,text,text,text,uuid) to authenticated;

commit;
