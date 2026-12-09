begin;

-- Store the exact immutable version that was selected. Removing a family
-- record archives its metadata and retains its original and adjusted objects.
alter table family_private.book_record_photos add column source_path text;

-- Existing attachments were authorized when added under the previous rules.
update family_private.book_record_photos r
set source_path=public.family_record_media_path(a.owner_user_id,a.id,r.adjustment_id)
from public.family_record_assets a
where a.id=r.asset_id and a.asset_type='photo';

create or replace function public.add_book_record_photo(input_answer uuid,input_asset uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare project public.book_projects; asset public.family_record_assets; new_id uuid; selected_path text;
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
    where a.id=input_asset and a.asset_type='photo' and a.family_id=project.family_id;
  if not found then raise insufficient_privilege; end if;
  select r.id into new_id from family_private.book_record_photos r
    where r.answer_id=input_answer and r.asset_id=input_asset;
  if found then return new_id; end if;
  if (select count(*) from public.media_assets m where m.answer_id=input_answer and m.asset_type='photo')
    +(select count(*) from family_private.book_record_photos r where r.answer_id=input_answer)>=3 then
    raise exception '語りに添えられる写真は3枚までです';
  end if;
  select o.name into selected_path from storage.objects o
    where o.bucket_id='family-record-media'
      and o.name=public.family_record_media_path(asset.owner_user_id,asset.id,asset.adjustment_id);
  if not found then raise exception '記録の写真を開けませんでした'; end if;

  insert into family_private.book_record_photos(answer_id,book_project_id,person_id,asset_id,adjustment_id,added_by,caption,source_path)
    values(input_answer,project.id,project.subject_person_id,asset.id,asset.adjustment_id,auth.uid(),asset.caption,selected_path)
    on conflict(answer_id,asset_id) do nothing returning id into new_id;
  if new_id is null then
    select r.id into new_id from family_private.book_record_photos r where r.answer_id=input_answer and r.asset_id=input_asset;
  end if;
  return new_id;
end;
$$;

-- The preview, PDF and order still enforce their own BOOK permissions.
-- A selected path carries no permission to browse the original record.
create or replace function family_private.book_record_photo_source(input_reference uuid)
returns text language sql stable set search_path='' as $$
  select o.name from family_private.book_record_photos r
  join storage.objects o on o.bucket_id='family-record-media' and o.name=r.source_path
  where r.id=input_reference;
$$;

create or replace function family_private.freeze_selected_book_record_photos()
returns trigger language plpgsql security definer set search_path='' as $$
declare extra jsonb; actor uuid;
begin
  if exists(select from public.book_work_manifests w where w.id=new.work_manifest_id and w.confirmed_at is not null) then return new; end if;
  select o.purchaser_user_id into actor from public.commerce_orders o where o.id=new.order_id;
  if exists(
    select from family_private.book_record_photos r join public.book_work_manifests w
      on w.id=new.work_manifest_id and w.book_project_id=r.book_project_id and r.answer_id=any(w.answer_ids)
    where not exists(
      select from storage.objects o where o.bucket_id='photos'
        and o.name='book-record-snapshot/'||r.book_project_id::text||'/'||actor::text||'/'||new.work_revision::text||'/'||r.id::text||'.jpg'
    )
  ) then raise exception '記録から添えた写真を確認してから、もう一度お試しください'; end if;
  select jsonb_agg(jsonb_build_object('id',r.id,'answer_id',r.answer_id,'book_project_id',r.book_project_id,
    'asset_type','photo','created_at',r.created_at,
    'storage_path','book-record-snapshot/'||r.book_project_id::text||'/'||actor::text||'/'||new.work_revision::text||'/'||r.id::text||'.jpg',
    'meta_json',jsonb_build_object('caption',r.caption)) order by r.created_at,r.id)
  into extra from family_private.book_record_photos r join public.book_work_manifests w
    on w.id=new.work_manifest_id and w.book_project_id=r.book_project_id and r.answer_id=any(w.answer_ids);
  if extra is not null then
    new.snapshot=jsonb_set(new.snapshot,'{media}',coalesce(new.snapshot->'media','[]')||extra);
    new.source_sha256=encode(extensions.digest(new.snapshot::text,'sha256'),'hex');
  end if;
  return new;
end;
$$;
drop function family_private.book_record_freeze_source_available(uuid,uuid);
drop function public.set_family_record_book_reuse(uuid,boolean);
drop function public.family_record_book_use_options(uuid);
alter table public.family_record_assets drop column book_reuse_allowed;

commit;
