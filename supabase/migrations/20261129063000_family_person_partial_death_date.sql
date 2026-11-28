alter table public.persons
  add column death_month smallint,
  add column death_day smallint,
  add constraint persons_death_month_range
    check (death_month is null or (death_year is not null and death_month between 1 and 12)),
  add constraint persons_death_day_valid check (
    case
      when death_day is null then true
      when death_year is null or death_year < 1 or death_month is null
        or death_month not between 1 and 12 then false
      else death_day between 1 and extract(day from
        (make_date(death_year, death_month, 1) + interval '1 month - 1 day'))
    end
  );
