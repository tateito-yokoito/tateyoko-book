begin;

alter table public.individual_web_applications
  add column reception_number text,
  add constraint individual_web_applications_reception_number_unique unique (reception_number);

create index individual_web_applications_accepted_list_idx
  on public.individual_web_applications (accepted_at desc, id desc)
  where accepted_at is not null;

create function public.assign_individual_application_reception_number()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea;
  candidate text;
  position integer;
begin
  if tg_op = 'UPDATE' then
    if new.reception_number is distinct from old.reception_number then
      raise exception '受付番号は変更できません。' using errcode = '23514';
    end if;
    if old.accepted_at is null and new.accepted_at is not null then
      new.snapshot := new.snapshot || jsonb_build_object('useShortReceiptNumberInMail', true);
    end if;
  elsif new.reception_number is not null then
    raise exception '受付番号は自動で発行されます。' using errcode = '23514';
  elsif new.accepted_at is not null then
    new.snapshot := new.snapshot || jsonb_build_object('useShortReceiptNumberInMail', true);
  end if;

  if new.accepted_at is null or new.reception_number is not null then
    return new;
  end if;

  for attempt in 1..32 loop
    bytes := uuid_send(gen_random_uuid());
    candidate := 'BOOK-';
    for position in 0..5 loop
      candidate := candidate || substr(alphabet, (get_byte(bytes, position) % length(alphabet)) + 1, 1);
    end loop;
    if pg_try_advisory_xact_lock(1227301689, hashtext(candidate)) then
      if not exists (
        select 1 from public.individual_web_applications a where a.reception_number = candidate
      ) then
        new.reception_number := candidate;
        return new;
      end if;
    end if;
  end loop;

  raise exception '受付番号を発行できませんでした。' using errcode = '40001';
end;
$$;

revoke all on function public.assign_individual_application_reception_number() from public, anon, authenticated;

create trigger assign_individual_application_reception_number
before insert or update of accepted_at, reception_number on public.individual_web_applications
for each row execute function public.assign_individual_application_reception_number();

update public.individual_web_applications
set accepted_at = accepted_at
where accepted_at is not null and reception_number is null;

alter table public.individual_web_applications
  add constraint individual_web_applications_reception_number_format
    check ((accepted_at is null) = (reception_number is null)
      and (reception_number is null or reception_number ~ '^BOOK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'));

commit;
