begin;

create table public.tsumugi_demo_publication (
  singleton boolean primary key check (singleton),
  revision integer not null default 0 check (revision >= 0),
  snapshot jsonb not null default '{"records":[],"stories":[]}'::jsonb
    check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 12000000),
  published_at timestamptz
);
alter table public.tsumugi_demo_publication enable row level security;
revoke all on public.tsumugi_demo_publication from public, anon, authenticated;
grant select, update on public.tsumugi_demo_publication to service_role;
insert into public.tsumugi_demo_publication(singleton) values (true);

commit;
