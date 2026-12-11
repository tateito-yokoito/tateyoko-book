begin;

create table family_private.family_storage_usage (
  family_id uuid primary key references public.families(id) on delete cascade,
  used_bytes bigint not null default 0 check (used_bytes >= 0)
);
create table family_private.family_storage_objects (
  object_id uuid primary key,
  family_id uuid not null references family_private.family_storage_usage(family_id) on delete cascade,
  size_bytes bigint not null check (size_bytes > 0)
);
create table family_private.family_tree_creation_history (
  creator_id uuid primary key,
  created_at timestamptz not null default now()
);
create index family_storage_objects_family_idx on family_private.family_storage_objects(family_id);
alter table family_private.family_storage_usage enable row level security;
alter table family_private.family_storage_objects enable row level security;
alter table family_private.family_tree_creation_history enable row level security;
revoke all on family_private.family_storage_usage,family_private.family_storage_objects,
  family_private.family_tree_creation_history from public,anon,authenticated;

create function family_private.family_storage_paid_books(input_family uuid)
returns bigint language sql stable set search_path='' as $$
  select count(*)
  from public.book_projects p
  join public.persons subject on subject.id=p.subject_person_id and subject.family_id=p.family_id
  where p.family_id=input_family
    and p.project_type='koebook'
    and p.access_status in ('paid','zero_paid','gifted','legacy')
    and (
      exists(select from public.commerce_orders o
        where o.book_project_id=p.id and o.includes_base_book
          and o.product_code in ('self_book_v1','standard_bundle_v2','premium_bundle_v2')
          and o.status in ('paid','zero_paid'))
      or (p.product_code='self_book_v1' and p.purchased_at is not null
        and p.access_status in ('paid','legacy')
        and not exists(select from public.commerce_orders o
          where o.book_project_id=p.id and o.includes_base_book))
    );
$$;

create function family_private.family_storage_source(input_bucket text,input_name text)
returns uuid language plpgsql stable set search_path='' as $$
declare
  object_key text := split_part(input_name,'/',2);
  uploader text := split_part(input_name,'/',1);
  source_family uuid;
begin
  if object_key !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return null; end if;
  case input_bucket
    when 'family-record-media' then
      select a.family_id into source_family from public.family_record_assets a
        where a.id=object_key::uuid and a.owner_user_id::text=uploader;
    when 'family-timeline-photos' then
      select a.family_id into source_family from public.family_timeline_photos a
        where a.id=object_key::uuid and a.created_by::text=uploader and a.storage_path=input_name
          and a.record_asset_id is null;
    when 'family-free-media','photos','audio' then
      select s.family_id into source_family from public.family_free_stories s where s.id=object_key::uuid;
    when 'family-ring-media' then
      select p.family_id into source_family from public.answers a
        join public.persons p on p.id=a.subject_person_id where a.id=object_key::uuid;
    else return null;
  end case;
  return source_family;
end;
$$;

-- The existing write rules still apply. The additional rule prevents the
-- ordinary BOOK buckets from attributing a free-story path to another tree.
create function public.family_shared_bucket_upload_allowed(input_bucket text,input_name text)
returns boolean language sql stable security definer set search_path='' as $$
  select case when input_bucket in ('photos','audio')
      and family_private.family_storage_source(input_bucket,input_name) is not null
    then coalesce(split_part(input_name,'/',1)=auth.uid()::text
      and public.family_free_story_can_write(split_part(input_name,'/',2)::uuid),false)
    else true end;
$$;
revoke all on function public.family_shared_bucket_upload_allowed(text,text) from public,anon,authenticated;
grant execute on function public.family_shared_bucket_upload_allowed(text,text) to authenticated;
create policy family_storage_shared_bucket_insert on storage.objects as restrictive for insert to authenticated
with check (public.family_shared_bucket_upload_allowed(bucket_id,name));
create policy family_storage_shared_bucket_update on storage.objects as restrictive for update to authenticated
with check (public.family_shared_bucket_upload_allowed(bucket_id,name));

insert into family_private.family_tree_creation_history(creator_id,created_at)
select owner_user_id,min(created_at) from public.families where owner_user_id is not null group by owner_user_id;

create function family_private.reserve_family_tree_creation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.owner_user_id is null then return new; end if;
  if auth.uid() is not null and exists(select from auth.users where id=auth.uid() and is_anonymous)
    then raise exception 'ログインしてから家系図を作成してください。' using errcode='42501'; end if;
  insert into family_private.family_tree_creation_history (creator_id) values(new.owner_user_id)
    on conflict do nothing;
  if not found then
    raise exception '自分で作成できる家系図は1つです。別の家系図への参加は招待から行えます。' using errcode='PT409';
  end if;
  return new;
end;
$$;
create trigger family_tree_creation_history before insert on public.families
for each row execute function family_private.reserve_family_tree_creation();

-- Install the trigger under the same write lock used during the backfill.
set local lock_timeout = '5s';
lock table storage.objects in share row exclusive mode;

-- Read Storage metadata once for installation. Include
-- attached legacy paths even when their filename predates the current convention.
insert into family_private.family_storage_usage(family_id)
select id from public.families;

with legacy as (
  select m.storage_bucket as bucket,m.storage_path as path,s.family_id
  from public.family_free_story_media m join public.family_free_stories s on s.id=m.story_id
  where m.record_asset_id is null
  union all
  select 'family-ring-media',m.storage_path,p.family_id
  from public.family_ring_story_media m join public.persons p on p.id=m.person_id
  where m.record_asset_id is null
), source as (
  select o.id,coalesce(l.family_id,family_private.family_storage_source(o.bucket_id,o.name)) as family_id,
    (o.metadata->>'size')::bigint as size_bytes
  from storage.objects o left join legacy l on l.bucket=o.bucket_id and l.path=o.name
  where o.bucket_id in ('family-record-media','family-timeline-photos','family-free-media','family-ring-media','audio','photos')
    and o.metadata->>'size' ~ '^[0-9]{1,18}$'
)
insert into family_private.family_storage_objects(object_id,family_id,size_bytes)
select id,family_id,size_bytes from source where family_id is not null and size_bytes>0;

update family_private.family_storage_usage u set used_bytes=s.total
from (select family_id,sum(size_bytes) as total from family_private.family_storage_objects group by family_id) s
where s.family_id=u.family_id;

create function family_private.family_media_file_limit(input_mime text)
returns bigint language sql immutable set search_path='' as $$
  select case
    when input_mime in ('image/jpeg','image/png','image/webp') then 30000000::bigint
    when input_mime in ('audio/mp4','audio/webm','audio/mpeg','audio/aac','audio/ogg','audio/wav','audio/x-wav') then 200000000::bigint
    when input_mime in ('video/mp4','video/quicktime','video/webm') then 500000000::bigint
    else 0::bigint end;
$$;

create function family_private.apply_family_storage_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  prior family_private.family_storage_objects;
  target uuid;
  actual_bytes bigint;
  mime text;
  file_limit bigint;
  delta bigint;
  capacity bigint;
begin
  if tg_op<>'INSERT' and old.bucket_id in
    ('family-record-media','family-timeline-photos','family-ring-media','family-free-media','audio','photos') then
    select * into prior from family_private.family_storage_objects where object_id=old.id;
  end if;
  if tg_op='DELETE' then
    if prior.object_id is not null then
      update family_private.family_storage_usage set used_bytes=used_bytes-prior.size_bytes where family_id=prior.family_id;
      delete from family_private.family_storage_objects where object_id=prior.object_id;
    end if;
    return old;
  end if;
  if new.bucket_id not in ('family-record-media','family-timeline-photos','family-ring-media','family-free-media',
    'family-person-portraits','audio','photos') and prior.object_id is null then return new; end if;

  if tg_op='UPDATE' and old.id=new.id and old.name=new.name and old.bucket_id=new.bucket_id
    and old.metadata->>'size' is not distinct from new.metadata->>'size'
    and old.metadata->>'mimetype' is not distinct from new.metadata->>'mimetype' then return new; end if;

  target := family_private.family_storage_source(new.bucket_id,new.name);
  if prior.object_id is not null and prior.family_id is distinct from target then
    raise exception '保存済みメディアの保存先は変更できません。' using errcode='42501';
  end if;
  if target is null and new.bucket_id in ('audio','photos') then return new; end if;
  if target is null and new.bucket_id<>'family-person-portraits' then
    raise exception '家系図の保存先を確認できません。' using errcode='42501';
  end if;
  mime := lower(split_part(coalesce(new.metadata->>'mimetype',''),';',1));
  file_limit := family_private.family_media_file_limit(mime);
  if new.bucket_id='family-person-portraits' then file_limit := case when file_limit=30000000 then 20000000 else 0 end; end if;
  if not coalesce(new.metadata->>'size' ~ '^[0-9]{1,18}$',false) then
    raise exception 'ファイルサイズを確認できません。' using errcode='22023';
  end if;
  actual_bytes := (new.metadata->>'size')::bigint;
  if actual_bytes not between 1 and file_limit then
    raise exception 'ファイルの形式または1ファイルの保存サイズ上限を確認してください。' using errcode='22023';
  end if;
  if target is null then return new; end if;
  delta := actual_bytes-coalesce(prior.size_bytes,0);
  insert into family_private.family_storage_usage(family_id) values(target) on conflict do nothing;
  if delta<>0 then
    capacity := 1000000000::bigint + 4000000000::bigint * family_private.family_storage_paid_books(target);
    -- The single quota row serializes concurrent uploads even across users.
    update family_private.family_storage_usage set used_bytes=used_bytes+delta
      where family_id=target and (delta<0 or used_bytes<=capacity-delta);
    if not found then raise exception 'FAMILY_STORAGE_LIMIT: 家系図の保存容量がいっぱいです。不要な記録を削除するか、容量を追加してからお試しください。' using errcode='PT413'; end if;
  end if;
  insert into family_private.family_storage_objects(object_id,family_id,size_bytes)
    values(new.id,target,actual_bytes) on conflict(object_id) do update set size_bytes=excluded.size_bytes;
  return new;
end;
$$;
create trigger family_storage_quota_change after insert or update or delete on storage.objects
for each row execute function family_private.apply_family_storage_change();

create function public.family_storage_quota(input_family uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('used_bytes',coalesce(u.used_bytes,0),
    'limit_bytes',1000000000::bigint+books.paid*4000000000::bigint,
    'additional_bytes',books.paid*4000000000::bigint)
  from public.families f
  left join family_private.family_storage_usage u on u.family_id=f.id
  cross join lateral (select family_private.family_storage_paid_books(f.id) as paid) books
  where f.id=input_family and auth.uid() is not null and family_private.tree_member(f.id,auth.uid());
$$;
revoke all on function public.family_storage_quota(uuid) from public,anon,authenticated;
grant execute on function public.family_storage_quota(uuid) to authenticated;
revoke all on function family_private.family_storage_paid_books(uuid), family_private.family_storage_source(text,text),
  family_private.family_media_file_limit(text), family_private.reserve_family_tree_creation(),
  family_private.apply_family_storage_change() from public,anon,authenticated;

alter table public.family_timeline_photos
  drop constraint family_timeline_photos_size_bytes_check,
  add constraint family_timeline_photos_size_bytes_check check
    (size_bytes between 1 and case when asset_type='video' then 500000000 else 30000000 end) not valid;

update storage.buckets set file_size_limit = case id
  when 'family-person-portraits' then 20000000
  when 'family-free-media' then 200000000
  when 'family-ring-media' then 200000000
  else 500000000 end
where id in ('family-record-media','family-timeline-photos','family-person-portraits','family-free-media','family-ring-media');

commit;
