begin;

create table family_private.book_customer_confirmation (
  book_project_id uuid primary key references public.book_projects(id) on delete cascade,
  started_at timestamptz not null default now(),
  started_by uuid not null,
  source text not null check(source in ('staff','creator'))
);
alter table family_private.book_customer_confirmation enable row level security;
revoke all on family_private.book_customer_confirmation from public,anon,authenticated;

create function family_private.book_customer_confirmation_status(p uuid, start_confirmation boolean, staff boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  ready boolean := false;
  started timestamptz;
  active_paid boolean := false;
begin
  if actor is null then raise insufficient_privilege; end if;
  if staff then
    if not exists(select from public.admin_users where user_id=actor and role='owner' and is_active)
      then raise insufficient_privilege; end if;
  elsif not coalesce(public.family_creator(p) or family_private.manages_book_answers(p,actor),false)
    or not coalesce(public.experience_data_allowed(p,false),false)
    then raise insufficient_privilege;
  end if;

  -- Serialize an explicit transition with completion or a concurrent retry.
  if start_confirmation then
    perform 1 from public.book_projects where id=p for update;
  end if;

  select bp.status='active' and bp.access_status='paid'
    and not exists(select from public.book_work_manifests w where w.book_project_id=p and w.confirmed_at is not null)
    and exists(select from public.experience_contracts c where c.book_project_id=p
      and c.payment_confirmed_at is not null and c.production_started_at is not null and c.refund_confirmed_at is null)
  into active_paid from public.book_projects bp where bp.id=p;

  if active_paid and (staff or public.experience_data_allowed(p,true)) then
    select exists(
      select from public.answers a join public.book_projects bp on bp.id=a.book_project_id
      join public.user_questions q on q.id=a.user_question_id and q.book_project_id=bp.id and q.is_active
      where bp.id=p and a.subject_person_id=bp.subject_person_id
        and coalesce(q.meta_json->>'onboarding_group','')<>'trial_experience'
        and public.book_answer_can_be_included(a.id)
        and coalesce(nullif(btrim(a.transcript_edited),''),nullif(btrim(a.transcript_readable),''),
          nullif(btrim(a.transcript_essay),''),nullif(btrim(a.transcript_clean),''),nullif(btrim(a.transcript_raw),'')) is not null
    ) into ready;
  end if;

  if start_confirmation then
    if not ready then raise exception 'No reviewable stories in an active paid BOOK' using errcode='22023'; end if;
    insert into family_private.book_customer_confirmation(book_project_id,started_by,source)
      values(p,actor,case when staff then 'staff' else 'creator' end) on conflict(book_project_id) do nothing;
  end if;
  select c.started_at into started from family_private.book_customer_confirmation c where c.book_project_id=p;
  return jsonb_build_object('started_at',started,'can_start',ready);
end;
$$;

create function public.book_customer_confirmation_status(p uuid, start_confirmation boolean default false, staff boolean default false)
returns jsonb language sql security definer set search_path='' as $$
  select family_private.book_customer_confirmation_status(p,coalesce(start_confirmation,false),coalesce(staff,false));
$$;
revoke all on function family_private.book_customer_confirmation_status(uuid,boolean,boolean),
 public.book_customer_confirmation_status(uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function
 public.book_customer_confirmation_status(uuid,boolean,boolean) to authenticated;

commit;
