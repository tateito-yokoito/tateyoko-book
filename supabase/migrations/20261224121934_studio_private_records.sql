begin;

-- Use the normal record path and quota accounting, but keep the reserved
-- record and its storage object invisible until the existing BOOK handoff.
alter table public.family_record_assets add column studio_pending boolean not null default false;

create table book_studio.record_uploads (
  asset_id uuid primary key references public.family_record_assets(id) on delete cascade,
  project uuid not null references book_studio.drafts(project) on delete cascade,
  mime text not null check (mime in ('image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm')),
  expected_size bigint not null check (expected_size > 0),
  verified_at timestamptz
);
create index studio_record_uploads_project on book_studio.record_uploads(project);
alter table book_studio.record_uploads enable row level security;
revoke all on book_studio.record_uploads from public,anon,authenticated;

create policy hide_studio_pending_records on public.family_record_assets
as restrictive for all to authenticated,anon using (not studio_pending) with check (not studio_pending);

-- SECURITY DEFINER paths also have to respect the staging boundary.
create function book_studio.guard_record_handoff() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.studio_pending and not (
    not new.studio_pending and new.ready and exists (
      select from book_studio.record_uploads u
      join book_studio.drafts d on d.project=u.project and d.stage='released'
      where u.asset_id=old.id and u.verified_at is not null and d.account=old.owner_user_id
    )
  ) then
    raise exception 'お届けする準備ができるまで、この記録は変更できません' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function book_studio.guard_record_handoff() from public,anon,authenticated;
create trigger guard_studio_pending_record before update on public.family_record_assets
for each row when (old.studio_pending) execute function book_studio.guard_record_handoff();

create function book_studio.handoff_records() returns trigger
language plpgsql security definer set search_path='' as $$
declare published uuid;
begin
  if not exists(select from book_studio.record_uploads where project=new.project and verified_at is not null) then
    return new;
  end if;
  if not exists(select from public.user_person_links
    where user_id=new.account and person_id=new.subject and role='self') then
    raise exception '記録のお届け先を確認してください' using errcode='42501';
  end if;
  for published in
    update public.family_record_assets a set studio_pending=false,ready=true
    from book_studio.record_uploads u, public.book_projects b
    where b.id=new.project and b.owner_user_id=new.account and b.subject_person_id=new.subject
      and u.project=b.id and u.asset_id=a.id and u.verified_at is not null
      and a.studio_pending and a.owner_user_id=new.account and a.family_id=b.family_id
    returning a.id
  loop
    insert into family_private.record_asset_scopes(asset_id,scope,group_ids)
      values(published,'private','{}');
    insert into public.family_record_people(record_id,person_id) values(published,new.subject);
  end loop;
  if exists(select from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
    where u.project=new.project and u.verified_at is not null and a.studio_pending) then
    raise exception '記録のお届け先を確認してください' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function book_studio.handoff_records() from public,anon,authenticated;
create trigger studio_deliver_private_records after update of stage on book_studio.drafts
for each row when (old.stage is distinct from new.stage and new.stage='released')
execute function book_studio.handoff_records();

commit;
