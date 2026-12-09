-- Keep the previously validated BOOK-only implementation behind a wrapper.
alter function public.claim_individual_bank_book(text, uuid) set schema family_private;
revoke all on function family_private.claim_individual_bank_book(text, uuid)
  from public, anon, authenticated, service_role;

create function public.claim_individual_bank_book(input_receipt_token text, input_project_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare target_application_id uuid;
begin
  if auth.uid() is null or input_receipt_token is null
    or input_receipt_token !~ '^[a-f0-9]{64}$' then
    raise exception '申込み控えと本人確認をご確認ください' using errcode = '42501';
  end if;
  select a.id into target_application_id from public.individual_web_applications a
    join auth.users u on u.id = auth.uid() and u.email_confirmed_at is not null
      and lower(btrim(u.email)) = lower(btrim(a.applicant->>'email'))
    where a.receipt_hash = encode(extensions.digest(input_receipt_token, 'sha256'), 'hex')
    for update of a;
  if exists (select 1 from family_private.individual_bank_book_activations
    where family_private.individual_bank_book_activations.application_id = target_application_id
      and interview_total > 0) then
    raise exception '聞き取り制作の日程相談からお進みください' using errcode = '22023';
  end if;
  return family_private.claim_individual_bank_book(input_receipt_token, input_project_id);
end;
$$;
revoke all on function public.claim_individual_bank_book(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_individual_bank_book(text, uuid) to authenticated;
