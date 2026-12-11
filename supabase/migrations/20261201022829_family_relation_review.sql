begin;
alter table public.family_person_relations add column archived_at timestamptz;
alter table family_private.profile_change_requests
  drop constraint profile_change_requests_field_name_check,
  add constraint profile_change_requests_field_name_check check (field_name in ('birth_year','death_year','family_name','given_name','archive_relation')),
  add column relation_id uuid references public.family_person_relations(id),
  add constraint relation_change_target check ((field_name='archive_relation')=(relation_id is not null));
create unique index one_pending_relation_archive on family_private.profile_change_requests(relation_id) where status='pending' and relation_id is not null;
create table family_private.change_votes (
  request_id uuid not null references family_private.profile_change_requests(id),
  voter uuid not null references auth.users(id),
  voted_at timestamptz not null default now(),
  primary key(request_id,voter)
);
alter table family_private.change_votes enable row level security;
revoke all on family_private.change_votes from public,anon,authenticated;
revoke update,delete on public.family_person_relations from authenticated;
grant update(person_a_id,person_b_id,relation_type,spouse_end_reason,family_id) on public.family_person_relations to authenticated;
create policy active_tree_relations on public.family_person_relations as restrictive for select to authenticated using(archived_at is null);

create function family_private.relation_reviewers(target uuid)
returns table(actor uuid, responsibility text) language sql stable security definer set search_path='' as $$
  with rel as(select * from public.family_person_relations where id=target)
  select f.owner_user_id,'admin' from rel join public.families f on f.id=rel.family_id
  union select l.user_id,'subject' from rel join public.user_person_links l on l.person_id in(rel.person_a_id,rel.person_b_id)
    where l.role='self' and family_private.tree_member(rel.family_id,l.user_id)
  union select c.registered_by,'subject' from rel join family_private.relation_contributors c on c.relation_id=rel.id
    where family_private.tree_member(rel.family_id,c.registered_by)
    and not exists(select 1 from public.user_person_links l where l.person_id in(rel.person_a_id,rel.person_b_id) and l.role='self');
$$;
create function public.request_family_relation_archive(input_relation uuid,input_reason text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare rel public.family_person_relations%rowtype; request uuid; version bigint;
begin
  select * into rel from public.family_person_relations where id=input_relation for update;
  select xmin::text::bigint into version from public.family_person_relations where id=input_relation;
  if rel.id is null or rel.archived_at is not null or not public.family_tree_person_visible(rel.person_a_id)
    or not public.family_tree_person_visible(rel.person_b_id) then raise exception '操作できません' using errcode='42501'; end if;
  insert into family_private.profile_change_requests(family_id,person_id,field_name,before_version,before_value,after_value,reason,requested_by,relation_id)
    values(rel.family_id,rel.person_a_id,'archive_relation',version,to_jsonb(rel),'null'::jsonb,coalesce(input_reason,''),auth.uid(),rel.id) returning id into request;
  insert into family_private.family_notifications(recipient_id,request_id,event)
    select distinct actor,request,'requested' from family_private.relation_reviewers(rel.id) where actor<>auth.uid();
  return request;
end;
$$;
create or replace function public.family_profile_change(input_request uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(r) || jsonb_build_object('approvals',(select count(*) from family_private.change_votes v where v.request_id=r.id))
  from family_private.profile_change_requests r where r.id=input_request and family_private.tree_member(r.family_id,auth.uid())
    and (r.requested_by=auth.uid() or case when r.relation_id is not null then exists(
      select 1 from family_private.relation_reviewers(r.relation_id) where actor=auth.uid())
      else auth.uid() in(select family_private.profile_reviewers(r.person_id,r.field_name)) end);
$$;
alter function public.decide_family_profile_change(uuid,boolean) set schema family_private;
revoke all on function family_private.decide_family_profile_change(uuid,boolean) from public,anon,authenticated;
create function public.decide_family_profile_change(input_request uuid,input_approve boolean)
returns text language plpgsql security definer set search_path='' as $$
declare r family_private.profile_change_requests%rowtype; rel public.family_person_relations%rowtype; version bigint; outcome text;
begin
  select * into r from family_private.profile_change_requests where id=input_request for update;
  if r.relation_id is null then return family_private.decide_family_profile_change(input_request,input_approve); end if;
  if input_approve is null or r.requested_by=auth.uid() or not family_private.tree_member(r.family_id,auth.uid())
    or not exists(select 1 from family_private.relation_reviewers(r.relation_id) where actor=auth.uid()) then
    raise exception '承認権限がありません' using errcode='42501'; end if;
  if r.status<>'pending' then return r.status; end if;
  select * into rel from public.family_person_relations where id=r.relation_id for update;
  select xmin::text::bigint into version from public.family_person_relations where id=r.relation_id;
  if not input_approve then outcome:='denied';
  elsif version is distinct from r.before_version or not family_private.tree_member(r.family_id,r.requested_by)
    or not public.family_tree_person_visible(rel.person_a_id) or not public.family_tree_person_visible(rel.person_b_id)
    then outcome:='stale';
  else
    insert into family_private.change_votes(request_id,voter) values(r.id,auth.uid()) on conflict do nothing;
    if not exists(with votes as (
      select rr.* from family_private.change_votes v join family_private.relation_reviewers(r.relation_id) rr on rr.actor=v.voter
      where v.request_id=r.id and v.voter<>r.requested_by)
      select 1 from votes a join votes b on a.actor<>b.actor where a.responsibility='admin' and b.responsibility='subject') then return 'pending'; end if;
    update public.family_person_relations set archived_at=now() where id=r.relation_id;
    outcome:='applied';
  end if;
  update family_private.profile_change_requests set decided_at=now(),decided_by=auth.uid(),status=outcome,
    applied_at=case when outcome='applied' then now() end where id=r.id;
  insert into family_private.family_notifications(recipient_id,request_id,event) values(r.requested_by,r.id,outcome);
  return outcome;
end;
$$;
revoke all on function family_private.relation_reviewers(uuid) from public,anon,authenticated;
revoke all on function public.request_family_relation_archive(uuid,text),public.decide_family_profile_change(uuid,boolean) from public,anon;
grant execute on function public.request_family_relation_archive(uuid,text),public.decide_family_profile_change(uuid,boolean) to authenticated;
commit;
