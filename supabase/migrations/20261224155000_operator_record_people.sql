begin;
-- Do not create live people or public relationship rows for an unpublished tree.
alter table book_studio.record_uploads add column draft_people uuid[] not null default '{}';
create function book_studio.link_delivered_people() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (
    select from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
    cross join lateral unnest(u.draft_people) p(id)
    where u.project=new.project and a.ready and a.removed_at is null and
      (a.studio_pending or a.owner_user_id<>new.account or not exists
       (select from public.persons where id=p.id and family_id=a.family_id))
  ) then raise exception '関連人物を確認してください'; end if;
  insert into public.family_record_people(record_id,person_id)
    select a.id,p.id from book_studio.record_uploads u join public.family_record_assets a on a.id=u.asset_id
    cross join lateral unnest(u.draft_people) p(id)
    where u.project=new.project and a.ready and a.removed_at is null and u.verified_at is not null
    on conflict do nothing;
  return new;
end;
$$;
revoke all on function book_studio.link_delivered_people() from public,anon,authenticated;
-- Alphabetically after studio_deliver_private_records, in the same transaction.
create trigger studio_link_delivered_people after update of stage on book_studio.drafts
for each row when (new.stage='released' and old.stage is distinct from new.stage)
execute function book_studio.link_delivered_people();

create table book_studio.support_uploads(
 asset_id uuid primary key references public.family_record_assets(id) on delete cascade,
 session_id uuid not null references book_studio.operator_sessions(id) on delete cascade,
 mime text not null, expected_size bigint not null check(expected_size between 1 and 30000000),
 verified_at timestamptz
);
alter table book_studio.support_uploads enable row level security;
revoke all on book_studio.support_uploads from public,anon,authenticated;
-- Extend only the exact-path insert check. No general storage read/write grant.
do $body$
declare def text;
begin
 select pg_get_functiondef('book_studio.can_upload_record(text)'::regprocedure) into def;
 if strpos(def,'select exists (')=0 then raise exception 'unexpected upload policy'; end if;
 execute replace(def,'select exists (',$new$select exists (
    select from book_studio.support_uploads u
    join book_studio.operator_sessions s on s.id=u.session_id and s.mode='support' and s.project is null
    join public.admin_users adm on adm.user_id=s.actor and adm.is_active and adm.role in ('owner','operator')
    join public.family_record_assets a on a.id=u.asset_id and a.owner_user_id=s.recipient
    where s.actor=auth.uid() and s.closed is null and s.expires>now() and u.verified_at is null
      and not a.ready and not a.studio_pending and a.removed_at is null and a.asset_type='photo'
      and input_path=s.recipient::text||'/'||a.id::text||'/original'
      and not exists(select from book_studio.drafts where account=s.recipient and stage<>'released')
 ) or exists ($new$);
end;
$body$;
commit;
