-- A known month or day is useful even when the rest of the date is unknown.
-- Use a leap year only to check whether the month/day could exist.
alter table public.persons
  drop constraint persons_birth_day_range,
  drop constraint persons_birth_day_valid,
  drop constraint persons_birth_month_range,
  drop constraint persons_death_day_valid,
  drop constraint persons_death_month_range,
  add constraint persons_birth_month_range check (birth_month between 1 and 12),
  add constraint persons_birth_day_range check (birth_day between 1 and 31),
  add constraint persons_birth_day_valid check (
    case when birth_day is not null and birth_month between 1 and 12 then
      birth_day <= extract(day from (make_date(coalesce(birth_year,2000),birth_month,1) + interval '1 month - 1 day'))
    else true end
  ),
  add constraint persons_death_month_range check (death_month between 1 and 12),
  add constraint persons_death_day_valid check (
    case when death_day is null then true
      when death_day not between 1 and 31 then false
      when death_month between 1 and 12 then
        death_day <= extract(day from (make_date(coalesce(death_year,2000),death_month,1) + interval '1 month - 1 day'))
      else true end
  );

-- Keep the existing access checks, atomic relation creation and self guard.
-- The placeholder is a display label only. The surname and given name stay null.
create or replace function public.create_family_place_person_profile(
  input_family_id uuid,
  input_family_name text,
  input_given_name text,
  input_is_self boolean default false,
  input_birth_year integer default null,
  input_birth_month smallint default null,
  input_birth_day smallint default null
) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare
  result uuid;
  surname text := nullif(btrim(input_family_name),'');
  given text := nullif(btrim(input_given_name),'');
  full_name text;
begin
  full_name := btrim(concat_ws(' ',surname,given));
  if length(full_name) > 100
    or length(coalesce(surname,'')) > 100 or length(coalesce(given,'')) > 100 then
    raise exception 'Name is too long';
  end if;
  if (input_birth_year is not null and input_birth_year not between 1800 and 2200)
    or (input_birth_month is not null and input_birth_month not between 1 and 12)
    or (input_birth_day is not null and input_birth_day not between 1 and 31) then
    raise exception 'Invalid birth date';
  end if;
  if coalesce(input_is_self,false) then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
    select l.person_id into result from public.user_person_links l
      where l.user_id=auth.uid() and l.role='self' order by l.created_at,l.id limit 1;
    if result is not null then return result; end if;
  end if;
  full_name := coalesce(nullif(full_name,''),'名前未登録');
  result := public.create_family_place_person(input_family_id,full_name,input_is_self);
  update public.persons set family_name=surname,given_name=given,
    display_name=full_name,birth_year=input_birth_year,
    birth_month=input_birth_month,birth_day=input_birth_day
    where id=result and family_id=input_family_id;
  if not found then raise exception 'Person was not created'; end if;
  return result;
end;
$$;
