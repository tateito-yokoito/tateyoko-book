begin;

create table family_private.group_profile_details (
  person_id uuid primary key references public.persons(id) on delete cascade,
  group_id uuid not null references family_private.sharing_groups(id),
  medical text not null check (char_length(medical) <= 2000),
  religion text not null check (char_length(religion) <= 2000),
  other text not null check (char_length(other) <= 2000),
  revision uuid not null default gen_random_uuid()
);
alter table family_private.group_profile_details enable row level security;
revoke all on family_private.group_profile_details from public, anon, authenticated;

create function public.read_group_profile_details(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('group_id', d.group_id, 'medical', d.medical, 'religion', d.religion,
    'other', d.other, 'revision', d.revision)
  from family_private.group_profile_details d
  join family_private.sharing_group_members m on m.group_id=d.group_id and m.user_id=auth.uid()
  where d.person_id=input_person and public.family_place_access_allowed()
    and public.family_tree_person_visible(input_person);
$$;

create function public.save_group_profile_details(
  input_person uuid, input_group uuid, input_revision uuid,
  input_medical text, input_religion text, input_other text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  person public.persons%rowtype;
  detail family_private.group_profile_details%rowtype;
  next_revision uuid:=gen_random_uuid();
begin
  select * into person from public.persons where id=input_person for update;
  if person.id is null or not public.family_place_access_allowed()
    or not public.family_tree_person_visible(input_person)
    or not (public.family_ring_is_self(input_person) or exists(
      select from public.families f where f.id=person.family_id and f.owner_user_id=auth.uid()
        and not exists(select from public.user_person_links l where l.person_id=input_person and l.role='self')
    ))
    then raise insufficient_privilege;
  end if;
  perform 1 from family_private.sharing_groups g
  join family_private.sharing_group_members m on m.group_id=g.id and m.user_id=auth.uid()
  where g.id=input_group and g.family_id=person.family_id for share of m;
  if not found then raise insufficient_privilege; end if;
  select * into detail from family_private.group_profile_details where person_id=input_person for update;
  if found and (detail.group_id is distinct from input_group or detail.revision is distinct from input_revision)
    then raise exception '詳細情報を保存できませんでした。画面を開き直してください。';
  end if;
  if not found and input_revision is not null
    then raise exception '詳細情報を保存できませんでした。画面を開き直してください。';
  end if;
  if coalesce(btrim(input_medical),'')='' and coalesce(btrim(input_religion),'')='' and coalesce(btrim(input_other),'')='' then
    delete from family_private.group_profile_details where person_id=input_person;
    return null;
  end if;
  insert into family_private.group_profile_details values(
    input_person,input_group,coalesce(btrim(input_medical),''),coalesce(btrim(input_religion),''),
    coalesce(btrim(input_other),''),next_revision
  ) on conflict(person_id) do update set medical=excluded.medical,religion=excluded.religion,
    other=excluded.other,revision=excluded.revision;
  return next_revision;
end;
$$;

revoke all on function public.read_group_profile_details(uuid),public.save_group_profile_details(uuid,uuid,uuid,text,text,text) from public,anon;
grant execute on function public.read_group_profile_details(uuid),public.save_group_profile_details(uuid,uuid,uuid,text,text,text) to authenticated;
commit;
