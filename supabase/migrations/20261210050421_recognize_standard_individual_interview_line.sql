-- Accept the standard support line and the historical travel-inclusive line.
create or replace function public.approve_individual_interview_book(input_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  application public.individual_web_applications%rowtype;
  approval family_private.individual_bank_book_activations%rowtype;
  actor uuid := auth.uid();
  extras jsonb;
  line jsonb;
  standard_count integer := 0;
  premium_count integer := 0;
  quote_total integer;
begin
  if not exists (select 1 from public.admin_users where user_id = actor and role = 'owner' and is_active) then
    raise exception '管理権限がありません' using errcode = '42501';
  end if;
  select * into application from public.individual_web_applications
    where id = input_application_id for update;
  if application.accepted_at is null or application.paid_at is null
    or application.payment_method is distinct from 'bank'
    or not coalesce(application.payment_reference like 'bank:%', false)
    or nullif(application.applicant->>'email', '') is null
    or jsonb_typeof(application.snapshot#>'{offer,items}') is distinct from 'array'
    or not (application.snapshot#>'{offer,items}' @>
      '[{"label":"プレミアムBOOK（1冊）","amount":65000}]')
    or not ((application.snapshot#>'{offer,items}') @> '[{"label":"聞き取り・制作サポート","amount":30000}]'
      or (application.snapshot#>'{offer,items}') @> '[{"label":"聞き取り・制作サポート（交通費込み）","amount":30000}]') then
    raise exception '入金済みのプレミアムBOOKと聞き取りの見積もりを確認してください' using errcode = '22023';
  end if;
  -- Recognize legacy fixed-price lines and explicitly coded extra copies.
  -- Sold quotes with ambiguous lines remain available for manual handling.
  extras := (select coalesce(jsonb_agg(item), '[]'::jsonb)
    from jsonb_array_elements(application.snapshot#>'{offer,items}') item
    where item->>'label' is distinct from 'プレミアムBOOK（1冊）'
      and item->>'label' is distinct from '聞き取り・制作サポート（交通費込み）'
      and item->>'label' is distinct from '聞き取り・制作サポート');
  if jsonb_array_length(extras) + 2 <> jsonb_array_length(application.snapshot#>'{offer,items}') then
    raise exception 'BOOKと聞き取りの明細を確認してください' using errcode = '22023';
  end if;
  for line in select value from jsonb_array_elements(extras) loop
    if (line->>'quantity') is null or (line->>'quantity') !~ '^([1-9]|[12][0-9]|30)$' then
      raise exception '追加冊子の冊数を確認してください' using errcode = '22023';
    end if;
    case line->>'productCode'
      when 'standard_extra_v2' then
        standard_count := standard_count + (line->>'quantity')::integer;
        if (line->>'amount') is distinct from ((line->>'quantity')::integer * 5000)::text then
          raise exception 'スタンダード追加冊子の金額を確認してください' using errcode = '22023';
        end if;
      when 'premium_extra_v2' then
        premium_count := premium_count + (line->>'quantity')::integer;
        if (line->>'amount') is distinct from ((line->>'quantity')::integer * 35000)::text then
          raise exception 'プレミアム追加冊子の金額を確認してください' using errcode = '22023';
        end if;
      else
        raise exception '追加冊子の商品を確認してください' using errcode = '22023';
    end case;
  end loop;
  quote_total := 95000 + standard_count * 5000 + premium_count * 35000;
  if standard_count > 30 or premium_count > 30
    or application.snapshot#>>'{offer,total}' is distinct from quote_total::text then
    raise exception '見積もりの合計と冊数を確認してください' using errcode = '22023';
  end if;
  insert into family_private.individual_bank_book_activations
    (application_id, edition, approved_total, interview_total, standard_extra_count, premium_extra_count, approved_by)
  values (application.id, 'premium', quote_total, 30000, standard_count, premium_count, actor)
  on conflict (application_id) do nothing;
  select * into approval from family_private.individual_bank_book_activations where application_id = application.id;
  if approval.edition <> 'premium' or approval.approved_total <> quote_total or approval.interview_total <> 30000
    or approval.standard_extra_count <> standard_count or approval.premium_extra_count <> premium_count then
    raise exception 'この申込みには確認済みの条件があります' using errcode = '22023';
  end if;
end;
$$;

