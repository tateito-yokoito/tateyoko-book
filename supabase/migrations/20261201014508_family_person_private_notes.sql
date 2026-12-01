begin;
create table public.family_person_private_notes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person_id uuid not null references public.persons(id) on delete restrict,
  body text not null check (length(body) between 1 and 16000),
  primary key(user_id,person_id)
);
alter table public.family_person_private_notes enable row level security;
revoke all on public.family_person_private_notes from public,anon,authenticated;
grant select,insert,update(body),delete on public.family_person_private_notes to authenticated;
create policy own_note_read on public.family_person_private_notes for select to authenticated using(user_id=(select auth.uid()));
create policy own_note_create on public.family_person_private_notes for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.persons p where p.id=person_id and
  (public.can_read_joined_household(p.family_id) or exists(select 1 from public.families f where f.id=p.family_id and f.owner_user_id=(select auth.uid())))));
create policy own_note_edit on public.family_person_private_notes for update to authenticated
using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy own_note_delete on public.family_person_private_notes for delete to authenticated using(user_id=(select auth.uid()));
commit;
