create table public.individual_web_applications (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null,
  valid_until timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  receipt_hash text unique check (receipt_hash ~ '^[0-9a-f]{64}$'),
  applicant jsonb,
  due_date date,
  payment_method text check (payment_method in ('bank', 'card')),
  bank_snapshot jsonb,
  paid_at timestamptz,
  payment_reference text unique,
  stripe_session_id text unique,
  stripe_attempt integer not null default 0,
  stripe_attempt_at timestamptz,
  customer_mail_id text,
  operator_mail_id text,
  check ((accepted_at is null and receipt_hash is null and applicant is null
    and due_date is null and payment_method is null) or
    (accepted_at is not null and receipt_hash is not null and applicant is not null
    and due_date is not null and payment_method is not null)),
  check (payment_method is distinct from 'bank' or bank_snapshot is not null),
  check ((paid_at is null) = (payment_reference is null)),
  check (paid_at is null or accepted_at is not null)
);

alter table public.individual_web_applications enable row level security;
revoke all on table public.individual_web_applications from public, anon, authenticated;
grant select, insert, update on table public.individual_web_applications to service_role;
