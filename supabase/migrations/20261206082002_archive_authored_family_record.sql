begin;

alter table public.family_record_assets add column removed_at timestamptz,
  add constraint family_record_removed_not_ready check(removed_at is null or not ready);
create policy family_record_removed_select_guard on public.family_record_assets
  as restrictive for select to authenticated using (removed_at is null);
create policy family_record_removed_update_guard on public.family_record_assets
  as restrictive for update to authenticated using (removed_at is null) with check (removed_at is null);

create function public.remove_authored_family_record(input_asset uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.family_record_assets a set ready=false,removed_at=coalesce(a.removed_at,now())
  where a.id=input_asset and a.owner_user_id=auth.uid() and family_private.record_shelf_member(a.family_id);
  if not found then raise insufficient_privilege; end if;
end;
$$;
revoke all on function public.remove_authored_family_record(uuid) from public,anon,authenticated;
grant execute on function public.remove_authored_family_record(uuid) to authenticated;

commit;
