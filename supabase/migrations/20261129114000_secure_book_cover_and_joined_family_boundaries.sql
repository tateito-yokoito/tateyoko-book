begin;

CREATE OR REPLACE FUNCTION public.family_free_story_can_read(input_story_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select public.family_place_access_allowed() and exists (
    select 1 from public.family_free_stories s
    join public.families f on f.id=s.family_id
    join public.persons p on p.id=s.person_id and p.family_id=s.family_id
    where s.id=input_story_id and (
      (s.visibility='private' and public.family_ring_is_self(s.person_id))
      or (s.visibility='family' and (
        f.owner_user_id=auth.uid()
        or family_private.joined_household(s.family_id,auth.uid())
        or public.family_ring_is_self(s.person_id)
        or public.person_story_co_manager_allowed(s.person_id)))
    ));
$function$
;

create function public.book_cover_path_can_be_used(input_project uuid,input_path text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select input_path is null or input_path='' or (
    not exists (select 1 from public.media_assets m where m.storage_path=input_path
      and (m.book_project_id is distinct from input_project or not public.book_answer_can_be_included(m.answer_id)))
    and (input_path like 'book-covers/'||input_project::text||'/%'
      or exists(select 1 from public.media_assets m where m.storage_path=input_path
        and m.book_project_id=input_project and m.asset_type='photo'
        and public.book_answer_can_be_included(m.answer_id)))
  );
$$;
revoke all on function public.book_cover_path_can_be_used(uuid,text) from public,anon,authenticated;

create function public.guard_book_prepared_cover()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if exists(select 1 from public.book_work_manifests w where w.id=new.work_manifest_id and w.confirmed_at is null)
    and (not public.book_cover_path_can_be_used(new.book_project_id,new.snapshot->'cover'->>'cover_photo_path')
      or not public.book_cover_path_can_be_used(new.book_project_id,new.snapshot->'cover'->>'premium_cover_photo_path')) then
    raise exception '非公開の写真は表紙に使えません。表紙の写真を設定し直してください' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_book_prepared_cover() from public,anon,authenticated;
create trigger guard_book_prepared_cover before insert on public.book_order_work_snapshots
  for each row execute function public.guard_book_prepared_cover();

create function public.guard_supporter_cover_order_fields()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not public.book_completion_supporter_only(new.book_project_id,auth.uid()) then return new; end if;
  if tg_op='UPDATE' then
    if new.shipping_address is distinct from old.shipping_address
      or new.standard_extra_copy_count is distinct from old.standard_extra_copy_count
      or new.premium_copy_count is distinct from old.premium_copy_count
      or new.include_gift_package is distinct from old.include_gift_package then
      raise exception 'お届け先や追加冊子は制作管理者か共同管理者が変更してください' using errcode='42501';
    end if;
  elsif new.shipping_address is not null and exists (
      select 1 from jsonb_each_text(new.shipping_address) where nullif(btrim(value),'') is not null)
    or new.standard_extra_copy_count>0 or new.premium_copy_count>0 or new.include_gift_package then
    raise exception 'お届け先や追加冊子は制作管理者か共同管理者が変更してください' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_supporter_cover_order_fields() from public,anon,authenticated;
create trigger guard_supporter_cover_order_fields before insert or update on public.book_cover_settings
  for each row execute function public.guard_supporter_cover_order_fields();

commit;

