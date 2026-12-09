-- Both contract versions grant the voluntary BOOK guarantee once per subject.
create function family_private.enforce_book_gift_refund_once()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  subject_id uuid;
  versioned boolean := tg_table_schema = 'family_private';
begin
  if versioned then
    if new.scope <> 'book' then return new; end if;
    select subject_person_id into subject_id
      from public.experience_contracts where order_id = new.order_id;
    if subject_id is null then
      raise exception '主人公を確認してからBOOKの返金を処理してください' using errcode = '22023';
    end if;
  else
    subject_id := new.subject_person_id;
    if subject_id is null then return new; end if;
  end if;

  -- This is the same subject lock used by the existing refund request path.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(subject_id::text, 0));
  if (versioned and exists (
      select 1 from public.experience_refund_requests previous
      where previous.subject_person_id = subject_id and previous.order_id <> new.order_id
    )) or exists (
      select 1
      from family_private.book_refund_reviews previous
      join public.experience_contracts contract on contract.order_id = previous.order_id
      where contract.subject_person_id = subject_id and previous.order_id <> new.order_id
        and previous.scope = 'book' and previous.status <> 'failed'
    ) then
    raise exception '同じ主人公のBOOK返金保証は既に利用されています' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function family_private.enforce_book_gift_refund_once() from public, anon, authenticated;

create trigger enforce_book_gift_refund_once
before insert on family_private.book_refund_reviews
for each row execute function family_private.enforce_book_gift_refund_once();

create trigger enforce_book_gift_refund_once
before insert on public.experience_refund_requests
for each row execute function family_private.enforce_book_gift_refund_once();
