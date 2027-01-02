begin;

create table family_private.individual_bank_payment_reviews (
  application_id uuid primary key references public.individual_web_applications(id),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id),
  cancellation_note text,
  transfer_reference text unique,
  transfer_amount integer check (transfer_amount > 0),
  received_on date,
  recorded_at timestamptz,
  recorded_by uuid references auth.users(id),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  acceptance_note text,
  refund_reference text unique,
  refunded_on date,
  refunded_at timestamptz,
  refunded_by uuid references auth.users(id)
);
alter table family_private.individual_bank_payment_reviews enable row level security;
revoke all on family_private.individual_bank_payment_reviews from public, anon, authenticated, service_role;

create function public.individual_bank_reviews(input_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(application_id, jsonb_build_object(
    'status', case when refunded_at is not null then 'refunded'
      when cancelled_at is not null and transfer_reference is not null then 'refund_pending'
      when cancelled_at is not null then 'cancelled'
      when accepted_at is null then 'late_review' else 'accepted' end,
    'cancelledAt', cancelled_at, 'cancelNote', cancellation_note,
    'receivedOn', received_on, 'amount', transfer_amount, 'reference', transfer_reference,
    'refundedOn', refunded_on, 'refundReference', refund_reference
  )), '{}'::jsonb) from family_private.individual_bank_payment_reviews where application_id = any(input_ids);
$$;

-- Guard the normal paid transition, including calls from the previous Edge
-- version during a rollout. Review rows never confer a production entitlement.
create function family_private.guard_individual_bank_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actual_day date := coalesce((new.bank_snapshot->>'receivedOn')::date, (now() at time zone 'Asia/Tokyo')::date);
  held family_private.individual_bank_payment_reviews;
begin
  if new.payment_reference is null or new.payment_reference !~ '^bank:[a-zA-Z0-9_-]{3,100}$' then
    raise exception '入金照合番号をご確認ください' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.payment_reference, 315));
  select * into held from family_private.individual_bank_payment_reviews where application_id = new.id;
  if held.cancelled_at is not null or ((held.transfer_reference is not null or actual_day > new.due_date)
    and (held.accepted_at is null or held.transfer_reference is distinct from new.payment_reference
      or held.received_on is distinct from actual_day)) then
    raise exception '取消済みまたは期限後の着金は運営確認が必要です' using errcode = '23514';
  end if;
  if exists(select 1 from family_private.individual_bank_payment_reviews r
    where r.transfer_reference = new.payment_reference and r.application_id <> new.id) then
    raise exception 'この入金照合番号は既に使用されています' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function family_private.guard_individual_bank_payment() from public, anon, authenticated, service_role;
create trigger guard_individual_bank_payment before update of paid_at on public.individual_web_applications
for each row when (new.payment_method = 'bank' and old.paid_at is null and new.paid_at is not null)
execute function family_private.guard_individual_bank_payment();

create function public.manage_individual_bank_payment(
  input_actor uuid, input_id uuid, input_action text, input_amount integer default null,
  input_day date default null, input_reference text default null, input_note text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.individual_web_applications;
  r family_private.individual_bank_payment_reviews;
  local_today date := (now() at time zone 'Asia/Tokyo')::date;
  expected integer;
  reference text;
  actual_day date := coalesce(input_day, local_today);
begin
  if not exists(select 1 from public.admin_users where user_id = input_actor and role = 'owner' and is_active) then
    raise exception '管理権限がありません' using errcode = '42501';
  end if;
  select * into a from public.individual_web_applications where id = input_id for update;
  if a.accepted_at is null or a.payment_method is distinct from 'bank' then
    raise exception '確定済みの銀行振込のお申込みをご確認ください' using errcode = '22023';
  end if;
  select * into r from family_private.individual_bank_payment_reviews where application_id = input_id;
  expected := (a.snapshot#>>'{offer,total}')::integer;

  case input_action
    when 'cancel_bank' then
      if a.paid_at is not null then
        raise exception '入金を承認済みです。既存の返金手順でご確認ください' using errcode = '23514';
      end if;
      if r.cancelled_at is not null then return; end if;
      if coalesce(length(btrim(input_note)),0) not between 1 and 500 then
        raise exception '取消理由をご入力ください' using errcode = '22023';
      end if;
      insert into family_private.individual_bank_payment_reviews(application_id,cancelled_at,cancelled_by,cancellation_note)
      values(input_id,now(),input_actor,btrim(input_note)) on conflict(application_id) do update
      set cancelled_at=excluded.cancelled_at,cancelled_by=excluded.cancelled_by,cancellation_note=excluded.cancellation_note;
      return;

    when 'record_bank_refund' then
      if r.cancelled_at is null or r.transfer_reference is null or a.paid_at is not null then
        raise exception '取消後の着金記録をご確認ください' using errcode = '23514';
      end if;
      if coalesce(input_reference,'') !~ '^[a-zA-Z0-9_-]{3,100}$' or input_day is null
         or input_day < r.received_on or input_day > local_today then
        raise exception '返金日と返金照合番号をご確認ください' using errcode = '22023';
      end if;
      if r.refunded_at is not null then
        if input_reference = r.refund_reference and input_day = r.refunded_on then return; end if;
        raise exception '別の内容で返金を記録済みです' using errcode = '23514';
      end if;
      update family_private.individual_bank_payment_reviews set
        refund_reference=input_reference, refunded_on=input_day, refunded_at=now(), refunded_by=input_actor
       where application_id=input_id;
      return;

    when 'accept_late_bank' then
      if r.cancelled_at is not null or r.transfer_reference is null or r.transfer_amount is distinct from expected then
        raise exception '申込みと確認待ちの着金金額をご確認ください' using errcode = '23514';
      end if;
      if a.paid_at is not null and r.accepted_at is not null then return; end if;
      if a.paid_at is not null or coalesce(length(btrim(input_note)),0) not between 1 and 500 then
        raise exception '期限後の着金を受理する理由をご入力ください' using errcode = '22023';
      end if;
      update family_private.individual_bank_payment_reviews set
        accepted_at=now(), accepted_by=input_actor, acceptance_note=btrim(input_note) where application_id=input_id;
      reference := r.transfer_reference;
      actual_day := r.received_on;

    when 'confirm_bank' then
      if input_amount is null or input_amount <= 0 or coalesce(input_reference,'') !~ '^[a-zA-Z0-9_-]{3,100}$'
         or actual_day < (a.accepted_at at time zone 'Asia/Tokyo')::date or actual_day > local_today then
        raise exception '振込金額、入金日、入金照合番号をご確認ください' using errcode = '22023';
      end if;
      reference := 'bank:' || input_reference;
      if a.paid_at is not null then
        if a.payment_reference = reference and input_amount = expected and
          (input_day is null or a.bank_snapshot->>'receivedOn' = input_day::text) then return; end if;
        raise exception '別の内容で入金を記録済みです' using errcode = '23514';
      end if;
      if r.transfer_reference is not null then
        if reference = r.transfer_reference and input_amount = r.transfer_amount and actual_day = r.received_on then return; end if;
        raise exception '別の着金が記録されています。入金明細をご確認ください' using errcode = '23514';
      end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(reference, 315));
      if exists(select 1 from public.individual_web_applications where payment_reference = reference) then
        raise exception 'この入金照合番号は既に使用されています' using errcode = '23505';
      end if;
      if r.cancelled_at is not null or actual_day > a.due_date then
        insert into family_private.individual_bank_payment_reviews
          (application_id,transfer_reference,transfer_amount,received_on,recorded_at,recorded_by)
        values (input_id,reference,input_amount,actual_day,now(),input_actor)
        on conflict(application_id) do update set transfer_reference=excluded.transfer_reference,
          transfer_amount=excluded.transfer_amount,received_on=excluded.received_on,
          recorded_at=excluded.recorded_at,recorded_by=excluded.recorded_by;
        return;
      end if;
      if input_amount is distinct from expected then
        raise exception '振込金額をご確認ください' using errcode = '22023';
      end if;
    else
      raise exception '管理操作をご確認ください' using errcode = '22023';
  end case;

  update public.individual_web_applications set paid_at=now(), payment_reference=reference,
    bank_snapshot=coalesce(bank_snapshot,'{}'::jsonb)||jsonb_build_object('receivedOn',actual_day)
   where id=input_id and paid_at is null;
end;
$$;

revoke all on function public.manage_individual_bank_payment(uuid,uuid,text,integer,date,text,text),
  public.individual_bank_reviews(uuid[]) from public, anon, authenticated;
grant execute on function public.manage_individual_bank_payment(uuid,uuid,text,integer,date,text,text),
  public.individual_bank_reviews(uuid[]) to service_role;
commit;
