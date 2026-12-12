begin;

alter table public.family_person_relations
  add column parentage_kind text,
  add constraint family_person_relations_parentage_kind_check check (
    parentage_kind is null or (
      relation_type = 'parent_child' and parentage_kind in ('biological', 'adoptive', 'unconfirmed')
    )
  );

grant update(parentage_kind) on public.family_person_relations to authenticated;

-- The existing validation trigger takes the family lock before this trigger runs.
-- Leave existing rows as they are. A null kind is the legacy/default biological line.
create function family_private.flag_parentage_confirmation()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  parent_count integer;
  same_gender boolean;
begin
  if new.relation_type <> 'parent_child' or new.parentage_kind is not null then
    return new;
  end if;

  select count(*), coalesce(bool_or(other.gender = added.gender and added.gender in ('male', 'female')), false)
    into parent_count, same_gender
  from public.family_person_relations r
  join public.persons other on other.id = r.person_a_id
  join public.persons added on added.id = new.person_a_id
  where r.family_id = new.family_id and r.person_b_id = new.person_b_id
    and r.relation_type = 'parent_child' and r.archived_at is null
    and r.person_a_id <> new.person_a_id;

  if parent_count >= 2 or same_gender then
    new.parentage_kind := 'unconfirmed';
  end if;
  return new;
end;
$$;

revoke all on function family_private.flag_parentage_confirmation() from public, anon, authenticated;

create trigger parentage_confirmation_before_insert
before insert on public.family_person_relations
for each row execute function family_private.flag_parentage_confirmation();

commit;
