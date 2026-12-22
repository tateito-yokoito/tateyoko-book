-- TEST only. No exposed schema, no customer policies or grants.
begin;
create table book_studio.operator_sessions (
 id uuid primary key default gen_random_uuid(), actor uuid not null, recipient uuid not null,
 mode text not null check(mode in ('view','support','studio')), project uuid,
 opened timestamptz not null default now(), expires timestamptz not null default now()+interval '15 minutes',
 closed timestamptz, check(actor<>recipient), check(mode<>'studio' or project is not null)
);
create table book_studio.operator_log (
 session_id uuid not null references book_studio.operator_sessions,
 at_time timestamptz not null default now(), action text not null, resource uuid, previous jsonb
);
alter table book_studio.operator_sessions enable row level security;
alter table book_studio.operator_log enable row level security;
revoke all on book_studio.operator_sessions, book_studio.operator_log from public, anon, authenticated;
commit;
