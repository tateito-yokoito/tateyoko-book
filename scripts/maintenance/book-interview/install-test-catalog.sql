-- Apply only in shared TEST (zpswxefgfabzvxdbtyvq).
create or replace function public.list_interview_production_test_cases()
returns table (
  "caseId" uuid, "receiptNumber" text, "bookId" uuid,
  subject text, "bookTitle" text, status text
)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.reception_number, p.id,
    case when p.id is not null then s.display_name end, p.title,
    case when p.id is not null then 'linked'
         when a.paid_at is not null then 'paid' else 'unpaid' end
  from public.individual_web_applications a
  left join family_private.individual_bank_book_activations x on x.application_id = a.id
  left join public.commerce_orders o on o.id = x.order_id and o.status = 'paid'
  left join public.book_projects p on p.id = o.book_project_id and p.status = 'active'
  left join public.persons s on s.id = p.subject_person_id
  where a.accepted_at is not null
    and lower(a.applicant->>'email') ~ '@example\.(invalid|test)$'
    and case when jsonb_typeof(a.snapshot#>'{offer,items}') = 'array' then
      exists (
        select from jsonb_array_elements(a.snapshot#>'{offer,items}') line
        where line->>'label' in ('聞き取り・制作サポート', '聞き取り・制作サポート（交通費込み）')
      )
      else false end
  order by p.id is not null desc, a.accepted_at desc, a.id;
$$;
revoke all on function public.list_interview_production_test_cases() from public, anon, authenticated;
grant execute on function public.list_interview_production_test_cases() to service_role;
