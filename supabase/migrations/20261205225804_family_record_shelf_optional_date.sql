alter table public.family_record_assets
  drop constraint family_record_assets_check,
  drop constraint family_record_assets_check1,
  add constraint family_record_assets_event_month_check
    check (event_month is null or (event_year is not null and event_month between 1 and 12)),
  add constraint family_record_assets_event_day_check
    check (event_day is null or (event_year is not null and event_month is not null
      and event_day between 1 and extract(day from make_date(event_year,event_month,1) + interval '1 month - 1 day')));
