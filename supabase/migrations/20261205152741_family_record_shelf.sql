begin;

create function family_private.record_shelf_member(input_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'is_anonymous', 'false') = 'false'
    and family_private.tree_member(input_family, auth.uid());
$$;
revoke all on function family_private.record_shelf_member(uuid) from public, anon, authenticated;
grant execute on function family_private.record_shelf_member(uuid) to authenticated;

create table public.family_record_assets (
  id uuid primary key,
  owner_user_id uuid not null default auth.uid() references auth.users(id),
  family_id uuid not null references public.families(id),
  asset_type text not null check (asset_type in ('photo','video')),
  adjustment_id uuid check (adjustment_id is null or asset_type = 'photo'),
  title text not null default '' check (length(title) <= 100),
  caption text not null default '' check (length(caption) <= 1000),
  event_year smallint check (event_year between 1 and 9999),
  event_month smallint check (event_month between 1 and 12 and event_year is not null),
  event_day smallint check (event_month is not null and event_day between 1 and
    extract(day from make_date(event_year,event_month,1) + interval '1 month - 1 day')),
  ready boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.family_record_people (
  record_id uuid not null references public.family_record_assets(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  primary key (record_id, person_id)
);
create index family_record_people_person on public.family_record_people (person_id, record_id);
create index family_record_assets_owner on public.family_record_assets (owner_user_id, family_id, created_at desc, id);
create index family_record_assets_family on public.family_record_assets (family_id);

alter table public.family_record_assets enable row level security;
alter table public.family_record_people enable row level security;
revoke all on public.family_record_assets, public.family_record_people from public, anon, authenticated;
grant select on public.family_record_assets to authenticated;
grant insert (id,family_id,asset_type) on public.family_record_assets to authenticated;
grant update (title,caption,event_year,event_month,event_day,adjustment_id,ready) on public.family_record_assets to authenticated;
grant select, insert, delete on public.family_record_people to authenticated;

create policy family_record_assets_owner on public.family_record_assets for all to authenticated
  using (owner_user_id = (select auth.uid()) and family_private.record_shelf_member(family_id))
  with check (owner_user_id = (select auth.uid()) and family_private.record_shelf_member(family_id));
create policy family_record_people_read on public.family_record_people for select to authenticated
  using (exists (select 1 from public.family_record_assets a where a.id = record_id)
    and public.family_tree_person_visible(person_id));
create policy family_record_people_remove on public.family_record_people for delete to authenticated
  using (exists (select 1 from public.family_record_assets a where a.id = record_id));
create policy family_record_people_add on public.family_record_people for insert to authenticated
  with check (
    public.family_tree_person_visible(person_id)
    and exists (
      select 1 from public.family_record_assets a join public.persons p on p.family_id = a.family_id
      where a.id = record_id and p.id = person_id
    )
  );

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('family-record-media','family-record-media',false,20000000,
  array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm']);

-- Existing permissive policies can apply to new buckets. These restrictive
-- policies enforce ownership even if another policy would allow the operation.
create policy family_record_media_owner_guard on storage.objects as restrictive for all to authenticated
  using (
    bucket_id <> 'family-record-media'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and exists (
        select 1 from public.family_record_assets a
        where a.owner_user_id = (select auth.uid()) and split_part(name,'/',2) = a.id::text
      )
    )
  )
  with check (
    bucket_id <> 'family-record-media'
    or (
      array_length(storage.foldername(name),1) = 2
      and (storage.foldername(name))[1] = (select auth.uid())::text
      and exists (
        select 1 from public.family_record_assets a
        where a.owner_user_id = (select auth.uid()) and split_part(name,'/',2) = a.id::text
          and (storage.filename(name) = 'original' or (a.asset_type = 'photo'
            and storage.filename(name) ~ '^adjusted-[0-9a-f-]{36}$'))
      )
    )
  );
create policy family_record_media_no_anon on storage.objects as restrictive for all to anon
  using (bucket_id <> 'family-record-media') with check (bucket_id <> 'family-record-media');
create policy family_record_media_immutable_update on storage.objects as restrictive for update to public
  using (bucket_id <> 'family-record-media') with check (bucket_id <> 'family-record-media');
create policy family_record_media_immutable_delete on storage.objects as restrictive for delete to public
  using (bucket_id <> 'family-record-media');
create policy family_record_media_no_sign on storage.objects as restrictive for select to public
  using (bucket_id <> 'family-record-media'
    or not storage.allow_any_operation(array['object.sign','object.sign_many']));
create policy family_record_media_read on storage.objects for select to authenticated
  using (bucket_id = 'family-record-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy family_record_media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'family-record-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function public.save_family_record_shelf(input_records jsonb, input_people uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare
  entry record;
  actor uuid := auth.uid();
  media_root text;
begin
  if actor is null or coalesce(cardinality(input_people),0) = 0 then
    raise exception '関連する人物を選んでください' using errcode = '22023';
  end if;
  for entry in
    select * from jsonb_to_recordset(input_records) as items(
      id uuid, title text, caption text, event_year smallint, event_month smallint, event_day smallint, adjustment_id uuid)
    order by id
  loop
    media_root := actor::text || '/' || entry.id::text || '/';
    if not exists (select 1 from storage.objects where bucket_id = 'family-record-media' and name = media_root || 'original')
        or (entry.adjustment_id is not null and not exists (
          select 1 from storage.objects where bucket_id = 'family-record-media'
            and name = media_root || 'adjusted-' || entry.adjustment_id::text
        )) then
      raise exception 'ファイルを確認できませんでした' using errcode = '22023';
    end if;
    update public.family_record_assets
      set title = coalesce(entry.title,''), caption = coalesce(entry.caption,''), event_year = entry.event_year,
        event_month = entry.event_month, event_day = entry.event_day, adjustment_id = entry.adjustment_id, ready = true
      where id = entry.id;
    if not found then
      raise exception '記録を編集できません' using errcode = '42501';
    end if;
    delete from public.family_record_people where record_id = entry.id;
    insert into public.family_record_people (record_id, person_id)
      select entry.id, person_id from (select distinct unnest(input_people) as person_id) as people;
  end loop;
end;
$$;
revoke all on function public.save_family_record_shelf(jsonb,uuid[]) from public, anon, authenticated;
grant execute on function public.save_family_record_shelf(jsonb,uuid[]) to authenticated;

commit;
