begin;

-- A checkout already prepared by an older version must pass the same checks
-- before it becomes a frozen edition. Existing completed editions stay fixed.
create function public.guard_book_frozen_private_sources()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if tg_op='UPDATE' and old.confirmed_at is not null then return new; end if;
  if new.confirmed_at is null then return new; end if;
  if exists(
    select 1 from jsonb_array_elements(
      coalesce(new.snapshot->'answers','[]'::jsonb)
      || coalesce(new.snapshot->'web_intro'->'answers','[]'::jsonb)) item
    where not exists(select 1 from public.answers a where a.id::text=item->>'id'
      and a.book_project_id=new.book_project_id and public.book_answer_can_be_included(a.id))
  ) or exists (
    select 1 from jsonb_array_elements(
      coalesce(new.snapshot->'media','[]'::jsonb)
      || coalesce(new.snapshot->'web_intro'->'media','[]'::jsonb)) item
    where not exists(select 1 from public.answers a where a.id::text=item->>'answer_id'
      and a.book_project_id=new.book_project_id and public.book_answer_can_be_included(a.id))
  ) or exists (
    select 1 from jsonb_array_elements(coalesce(new.snapshot->'videos','[]'::jsonb)) item
    where public.book_video_can_be_included((item->>'source_answer_id')::uuid,
      item->>'prompt_kind',new.book_project_id) is distinct from true
  ) or not public.book_cover_path_can_be_used(new.book_project_id,new.snapshot->'cover'->>'cover_photo_path')
    or not public.book_cover_path_can_be_used(new.book_project_id,new.snapshot->'cover'->>'premium_cover_photo_path') then
    raise exception '非公開の語りや添付が含まれています。制作管理者が収録内容を確認してください' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_book_frozen_private_sources() from public,anon,authenticated;
create trigger guard_book_frozen_private_sources before insert or update of confirmed_at
  on public.book_work_manifests for each row execute function public.guard_book_frozen_private_sources();

commit;
