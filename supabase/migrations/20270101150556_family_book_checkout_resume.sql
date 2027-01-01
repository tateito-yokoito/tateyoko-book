begin;

-- General availability permits authenticated accounts. Keep the BOOK, subject,
-- owning family and any linked subject's recorded consent tied together.
create function public.family_place_checkout_guard_v2(
  input_actor uuid, input_person_id uuid, input_project_id uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from auth.users u
      join public.families f on f.owner_user_id = u.id
      join public.persons p on p.family_id = f.id
      join public.book_projects b on b.subject_person_id = p.id
        and b.family_id = f.id and b.owner_user_id = u.id
     where u.id = input_actor and not coalesce(u.is_anonymous, false)
       and (u.banned_until is null or u.banned_until <= now())
       and p.id = input_person_id and b.id = input_project_id
       and b.project_type = 'koebook' and b.status = 'active'
       and b.access_status not in ('paid', 'gifted', 'legacy')
       and b.onboarding_preferences->>'family_place_person_id' = p.id::text
       and not exists (
         select 1 from public.voice_publications v
           join public.book_projects published on published.id = v.book_project_id
          where published.subject_person_id = p.id and published.family_id = f.id
            and v.status = 'published'
       )
       and not exists (
         select 1 from public.user_person_links l
          where l.person_id = p.id and l.role = 'self' and l.user_id <> u.id
            and not exists (
              select 1 from family_private.household_invites consent
               where consent.id::text = b.onboarding_preferences->>'household_purchase_approval'
                 and consent.family_id = f.id and consent.person_id = p.id
                 and consent.issuer_id = u.id and consent.accepted_by = l.user_id
                 and consent.start_join is not null and consent.accepted_at is not null
                 and consent.cancelled_at is null
            )
       )
  );
$$;

create function public.get_family_place_pending_checkout(
  input_actor uuid, input_person_id uuid, input_project_id uuid
) returns public.commerce_orders
language plpgsql stable security definer set search_path = ''
as $$
declare
  pending_ids uuid[];
  pending public.commerce_orders;
begin
  if not public.family_place_checkout_guard_v2(input_actor, input_person_id, input_project_id) then
    raise exception '主人公と作品の対応を確認できません' using errcode = '42501';
  end if;

  select array(select o.id from public.commerce_orders o
     where o.book_project_id = input_project_id and o.includes_base_book
       and o.status = 'checkout_pending'
     limit 2)
    into pending_ids;
  if cardinality(pending_ids) > 1 then
    raise exception 'このBOOKにお支払い手続きが複数あります。運営にご確認ください' using errcode = 'P0001';
  end if;
  if cardinality(pending_ids) = 0 then return null; end if;

  select * into pending from public.commerce_orders where id = pending_ids[1];
  if pending.purchaser_user_id is distinct from input_actor
     or pending.pricing_version is distinct from 'v2' or pending.order_type <> 'self' then
    raise exception 'このBOOKの既存のお支払い手続きを運営にご確認ください' using errcode = 'P0001';
  end if;
  return pending;
end;
$$;

create function public.create_family_place_checkout_order(
  input_actor uuid, input_person_id uuid, input_project_id uuid,
  input_edition text, input_production_method text, input_standard_extra_count integer,
  input_premium_extra_count integer, input_discount_code text, input_consultation_id uuid,
  input_request_key uuid, input_expected_quote jsonb, input_family_invitation_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  pending public.commerce_orders;
begin
  -- Serialize across sessions and devices before looking up or reserving an order.
  perform pg_advisory_xact_lock(hashtextextended(input_project_id::text, 312313));
  pending := public.get_family_place_pending_checkout(input_actor, input_person_id, input_project_id);

  if pending.id is not null then
    if pending.edition_v2 is distinct from input_edition
       or pending.production_method_v2 is distinct from input_production_method
       or pending.standard_extra_copy_count is distinct from input_standard_extra_count
       or pending.premium_extra_copy_count is distinct from input_premium_extra_count
       or pending.consultation_id_v2 is distinct from input_consultation_id
       or input_family_invitation_id is distinct from (
         select i.id from public.family_story_invitations i where i.commerce_order_id = pending.id limit 1
       )
       or pending.quote_snapshot_v2 is distinct from input_expected_quote then
      raise exception 'このBOOKには別の内容のお支払い手続きがあります。先に前のお支払い状況をご確認ください'
        using errcode = 'P0001';
    end if;
    return jsonb_build_object('order', to_jsonb(pending), 'quote', pending.quote_snapshot_v2, 'reused', true);
  end if;

  if exists (
    select 1 from public.commerce_orders o
     where o.book_project_id = input_project_id and o.includes_base_book
       and o.status in ('paid', 'zero_paid', 'refund_pending')
  ) then
    raise exception 'このBOOKはすでに購入済みか、返金手続き中です' using errcode = 'P0001';
  end if;

  return public.create_commerce_v2_order(
    input_actor, input_project_id, 'self', input_edition, input_production_method,
    input_standard_extra_count, input_premium_extra_count, input_discount_code,
    input_consultation_id, input_request_key, input_expected_quote, '{}'::jsonb, input_family_invitation_id
  );
end;
$$;

revoke all on function public.family_place_checkout_guard_v2(uuid,uuid,uuid),
  public.get_family_place_pending_checkout(uuid,uuid,uuid),
  public.create_family_place_checkout_order(uuid,uuid,uuid,text,text,integer,integer,text,uuid,uuid,jsonb,uuid)
  from public, anon, authenticated;
grant execute on function public.family_place_checkout_guard_v2(uuid,uuid,uuid),
  public.get_family_place_pending_checkout(uuid,uuid,uuid),
  public.create_family_place_checkout_order(uuid,uuid,uuid,text,text,integer,integer,text,uuid,uuid,jsonb,uuid)
  to service_role;

commit;
