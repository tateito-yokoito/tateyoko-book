alter table public.persons
  add column is_deceased boolean not null default false;

comment on column public.persons.is_deceased is
  'Explicit deceased status, including when the date is unknown. An existing death year also indicates a deceased person.';
