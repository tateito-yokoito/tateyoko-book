begin;

alter table public.persons
  add column birth_time time without time zone
  check (birth_time < time '24:00' and extract(second from birth_time) = 0);

create table public.family_timeline_photos (
  id uuid primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  fact_id uuid references public.family_person_profile_facts(id) on delete cascade,
  profile_event text check (profile_event in ('birth-year','death-year')),
  created_by uuid not null references auth.users(id),
  storage_path text generated always as (created_by::text || '/' || id::text) stored unique,
  caption text not null default '' check (char_length(caption) <= 240),
  size_bytes integer not null check (size_bytes between 1 and 20000000),
  ready boolean not null default false,
  created_at timestamptz not null default now(),
  check (num_nonnulls(fact_id,profile_event) = 1)
);
create index family_timeline_photos_person_idx on public.family_timeline_photos(person_id,created_at);
create index family_timeline_photos_fact_idx on public.family_timeline_photos(fact_id) where fact_id is not null;
create index family_timeline_photos_account_idx on public.family_timeline_photos(created_by,family_id);
alter table public.family_timeline_photos enable row level security;
revoke all on public.family_timeline_photos from public,anon,authenticated;
grant select,delete on public.family_timeline_photos to authenticated;
grant insert(id,family_id,person_id,fact_id,profile_event,created_by,caption,size_bytes),
  update(caption,ready) on public.family_timeline_photos to authenticated;

create policy family_timeline_photos_owner on public.family_timeline_photos
  for all to authenticated using (
    created_by=(select auth.uid()) and (select public.family_place_access_allowed())
  ) with check (
    created_by=(select auth.uid()) and (select public.family_place_access_allowed())
    and exists (
      select 1 from public.persons p join public.families f on f.id=p.family_id
      where p.id=family_timeline_photos.person_id and f.id=family_timeline_photos.family_id
        and f.owner_user_id=(select auth.uid())
    )
    and (fact_id is null or exists (
      select 1 from public.family_person_profile_facts f
      where f.id=family_timeline_photos.fact_id and f.person_id=family_timeline_photos.person_id
        and f.family_id=family_timeline_photos.family_id
    ))
    and (not ready or exists (
      select 1 from storage.objects o where o.bucket_id='family-timeline-photos'
        and o.name=family_timeline_photos.storage_path
    ))
  );

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('family-timeline-photos','family-timeline-photos',false,20000000,
    array['image/jpeg','image/png','image/webp']);

create policy family_timeline_photo_storage_guard on storage.objects
  as restrictive for all to authenticated using (
    bucket_id <> 'family-timeline-photos' or (
      (storage.foldername(name))[1]=(select auth.uid())::text and (select public.family_place_access_allowed())
    )
  ) with check (
    bucket_id <> 'family-timeline-photos' or (
      (storage.foldername(name))[1]=(select auth.uid())::text
      and (select public.family_place_access_allowed())
      and exists (select 1 from public.family_timeline_photos p
        where p.storage_path=storage.objects.name and p.created_by=(select auth.uid()))
    )
  );

create policy family_timeline_photo_storage_no_anon on storage.objects
  as restrictive for all to anon using (bucket_id <> 'family-timeline-photos')
  with check (bucket_id <> 'family-timeline-photos');

create policy family_timeline_photo_storage_owner on storage.objects
  for all to authenticated using (
    bucket_id='family-timeline-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
  ) with check (
    bucket_id='family-timeline-photos' and (storage.foldername(name))[1]=(select auth.uid())::text
  );

create function public.family_timeline_photo_usage(input_family_id uuid)
returns table(photo_count bigint,used_bytes bigint)
language sql stable security invoker set search_path=pg_catalog as $$
  select count(o.id),coalesce(sum((o.metadata->>'size')::bigint),0)::bigint
  from public.family_timeline_photos p
  join storage.objects o on o.bucket_id='family-timeline-photos' and o.name=p.storage_path
  where p.family_id=input_family_id and p.created_by=(select auth.uid()) and p.ready;
$$;
revoke all on function public.family_timeline_photo_usage(uuid) from public,anon;
grant execute on function public.family_timeline_photo_usage(uuid) to authenticated;

commit;
