begin;

create table family_private.book_record_photos (
  id uuid primary key default gen_random_uuid(),
  answer_id uuid not null references public.answers(id) on delete cascade,
  book_project_id uuid not null references public.book_projects(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete cascade,
  asset_id uuid references public.family_record_assets(id) on delete set null,
  adjustment_id uuid,
  added_by uuid not null,
  caption text not null default '',
  created_at timestamptz not null default now(),
  unique(answer_id,asset_id)
);
create index book_record_photos_project_idx on family_private.book_record_photos(book_project_id,answer_id);
alter table family_private.book_record_photos enable row level security;
revoke all on family_private.book_record_photos from public,anon,authenticated;

create function family_private.can_edit_book_record_photos(input_project uuid,input_actor uuid)
returns boolean language sql stable set search_path='' as $$
  select input_actor is not null and public.can_charge_book_completion(input_project,input_actor)
    and public.experience_data_allowed(input_project,true)
    and not exists(select from public.book_work_manifests w where w.book_project_id=input_project and w.confirmed_at is not null)
    and not exists(select from public.commerce_orders o where o.book_project_id=input_project
      and o.status='checkout_pending' and o.metadata->>'order_kind'='initial_completion');
$$;

create function public.add_book_record_photo(input_answer uuid,input_asset uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare project public.book_projects; asset public.family_record_assets; new_id uuid;
begin
  select p.* into project from public.answers a join public.book_projects p on p.id=a.book_project_id
    where a.id=input_answer and p.purchased_edition_v2 in ('standard','premium')
      and p.subject_person_id=a.subject_person_id for update of p;
  if not found or not family_private.can_edit_book_record_photos(project.id,auth.uid())
    or not public.book_answer_can_be_included(input_answer)
    or not family_private.record_shelf_person(project.family_id,project.subject_person_id) then
    raise insufficient_privilege;
  end if;
  select a.* into asset from family_private.read_family_record_context(project.subject_person_id,input_asset) a
    where a.asset_type='photo' and a.owner_user_id=auth.uid();
  if not found then raise insufficient_privilege; end if;
  select r.id into new_id from family_private.book_record_photos r
    where r.answer_id=input_answer and r.asset_id=input_asset;
  if found then return new_id; end if;
  if (select count(*) from public.media_assets m where m.answer_id=input_answer and m.asset_type='photo')
    +(select count(*) from family_private.book_record_photos r where r.answer_id=input_answer)>=3 then
    raise exception '語りに添えられる写真は3枚までです';
  end if;
  insert into family_private.book_record_photos(answer_id,book_project_id,person_id,asset_id,adjustment_id,added_by,caption)
    values(input_answer,project.id,project.subject_person_id,asset.id,asset.adjustment_id,auth.uid(),asset.caption)
    on conflict(answer_id,asset_id) do nothing returning id into new_id;
  if new_id is null then
    select r.id into new_id from family_private.book_record_photos r where r.answer_id=input_answer and r.asset_id=input_asset;
  end if;
  return new_id;
end;
$$;

create function public.remove_book_record_photo(input_reference uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target_project uuid;
begin
  select p.id into target_project from family_private.book_record_photos r
    join public.book_projects p on p.id=r.book_project_id
    where r.id=input_reference for update of p;
  if not found or not family_private.can_edit_book_record_photos(target_project,auth.uid()) then raise insufficient_privilege; end if;
  delete from family_private.book_record_photos r where r.id=input_reference and r.book_project_id=target_project;
end;
$$;

create function family_private.book_record_photo_source(input_reference uuid)
returns text language sql stable set search_path='' as $$
  select o.name from family_private.book_record_photos r
  join lateral family_private.read_family_record_context(r.person_id,r.asset_id) a on r.asset_id=a.id
  join storage.objects o on o.bucket_id='family-record-media'
    and o.name=public.family_record_media_path(a.owner_user_id,a.id,r.adjustment_id)
  where r.id=input_reference and a.asset_type='photo';
$$;

create function public.book_record_photos_for_preview(input_project uuid)
returns table(id uuid,answer_id uuid,asset_id uuid,caption text,available boolean)
language sql stable security definer set search_path='' as $$
  select r.id,r.answer_id,case when r.added_by=auth.uid() then r.asset_id end,
    case when family_private.book_record_photo_source(r.id) is not null then r.caption else '' end,
    family_private.book_record_photo_source(r.id) is not null
  from family_private.book_record_photos r
  where r.book_project_id=input_project and public.can_charge_book_completion(input_project,auth.uid())
    and public.experience_data_allowed(input_project,false) and public.book_answer_can_be_included(r.answer_id)
  order by r.created_at,r.id;
$$;

create function public.resolve_book_record_photo(input_reference uuid,input_project uuid default null,input_answer uuid default null)
returns text language sql stable security definer set search_path='' as $$
  select family_private.book_record_photo_source(r.id)
  from family_private.book_record_photos r
  where r.id=input_reference and (input_project is null or r.book_project_id=input_project)
    and (input_answer is null or r.answer_id=input_answer) and public.can_charge_book_completion(r.book_project_id,auth.uid())
    and public.experience_data_allowed(r.book_project_id,false) and public.book_answer_can_be_included(r.answer_id);
$$;

revoke all on function family_private.can_edit_book_record_photos(uuid,uuid),family_private.book_record_photo_source(uuid),
  public.add_book_record_photo(uuid,uuid),public.remove_book_record_photo(uuid),
  public.book_record_photos_for_preview(uuid),public.resolve_book_record_photo(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.add_book_record_photo(uuid,uuid),public.remove_book_record_photo(uuid),
  public.book_record_photos_for_preview(uuid),public.resolve_book_record_photo(uuid,uuid,uuid) to authenticated;
commit;
