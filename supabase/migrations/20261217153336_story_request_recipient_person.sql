alter table public.theme_memory_requests
  add column recipient_person_id uuid references public.persons(id) on delete set null;

create index theme_memory_requests_recipient_person_idx
  on public.theme_memory_requests (recipient_person_id)
  where recipient_person_id is not null;
