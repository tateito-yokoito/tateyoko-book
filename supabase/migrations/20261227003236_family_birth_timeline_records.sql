begin;

alter table book_studio.record_uploads add column birth_person_id uuid;

-- The same record serves the child's birth and its appearances on parent timelines.
create function public.save_family_records_for_birth(
  input_person uuid, input_people uuid[], input_records jsonb, input_birth uuid
) returns void language plpgsql security invoker set search_path='' as $$
declare entry jsonb;
begin
  if input_birth is null or not coalesce(input_birth=any(input_people),false) then
    raise invalid_parameter_value;
  end if;
  perform public.save_family_record_shelf_with_scope(input_records,input_people,input_person);
  for entry in select value from jsonb_array_elements(input_records) loop
    perform public.link_family_profile_event_record(input_birth,'birth-year',(entry->>'id')::uuid);
  end loop;
end;
$$;
revoke all on function public.save_family_records_for_birth(uuid,uuid[],jsonb,uuid) from public,anon;
grant execute on function public.save_family_records_for_birth(uuid,uuid[],jsonb,uuid) to authenticated;

-- A view preference belongs to the signed-in viewer and one timeline.
create table public.family_birth_timeline_hidden (
  viewer uuid not null default auth.uid() references auth.users on delete cascade,
  timeline_person uuid not null references public.persons on delete cascade,
  birth_person uuid not null references public.persons on delete cascade,
  primary key(viewer,timeline_person,birth_person)
);
alter table public.family_birth_timeline_hidden enable row level security;
revoke all on public.family_birth_timeline_hidden from public,anon,authenticated;
grant select,insert,delete on public.family_birth_timeline_hidden to authenticated;
create policy birth_timeline_read on public.family_birth_timeline_hidden
for select to authenticated using (viewer=(select auth.uid()));
create policy birth_timeline_hide on public.family_birth_timeline_hidden
for insert to authenticated with check (
  viewer=(select auth.uid()) and exists (
    select from public.persons timeline join public.persons child on child.family_id=timeline.family_id
    where timeline.id=timeline_person and child.id=birth_person
      and (timeline.id=child.id or exists (
        select from public.family_person_relations r
        where r.family_id=timeline.family_id and r.relation_type='parent_child'
          and r.person_a_id=timeline.id and r.person_b_id=child.id
          and r.archived_at is null and r.parentage_kind is distinct from 'unconfirmed'
      ))
  )
);
create policy birth_timeline_show on public.family_birth_timeline_hidden
for delete to authenticated using (viewer=(select auth.uid()));

-- Publish links only after the existing handoff steps have installed relatives and records.
create function book_studio.handoff_record_births() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into family_private.profile_event_records(person_id,profile_event,record_id)
  select child.id,'birth-year',a.id
  from book_studio.record_uploads u
  join public.family_record_assets a on a.id=u.asset_id
  join public.persons child on child.id=u.birth_person_id and child.family_id=a.family_id
  where u.project=new.project and a.owner_user_id=new.account
    and a.ready and not a.studio_pending and a.removed_at is null
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function book_studio.handoff_record_births() from public,anon,authenticated;
create trigger zz_studio_handoff_record_births after update of stage on book_studio.drafts
for each row when (old.stage is distinct from new.stage and new.stage='released')
execute function book_studio.handoff_record_births();

commit;
