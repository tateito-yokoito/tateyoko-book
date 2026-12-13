-- Contact addresses come from verified Auth records. Delivery flags remain independent.
create or replace function public.save_own_question_delivery_channels(
  receive_email boolean default null,
  receive_sms boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  account_id uuid := auth.uid();
  saved public.notification_preferences%rowtype;
  verified_phone_at timestamptz;
begin
  if account_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if (receive_email is true or receive_sms is true) and not exists (
    select 1 from auth.users u
    where u.id = account_id
      and (receive_email is not true or (u.email_confirmed_at is not null and nullif(u.email, '') is not null))
      and (receive_sms is not true or (u.phone_confirmed_at is not null and nullif(u.phone, '') is not null))
  ) then
    raise exception 'Verified contact required' using errcode = '22023';
  end if;

  if receive_sms is true then
    select u.phone_confirmed_at into verified_phone_at from auth.users u
    where u.id = account_id and length(u.phone) > 0
    for share;
    if verified_phone_at is null then
      raise exception 'Verified phone required' using errcode = '22023';
    end if;
  end if;

  insert into public.notification_preferences (
    user_id, email_enabled, sms_enabled, sms_consent_at, phone_verified_at
  )
  values (account_id, coalesce(receive_email, true), coalesce(receive_sms, false),
          case when receive_sms then now() end, verified_phone_at)
  on conflict (user_id) do update set
    email_enabled = coalesce(receive_email, notification_preferences.email_enabled),
    sms_enabled = coalesce(receive_sms, notification_preferences.sms_enabled),
    phone_verified_at = coalesce(verified_phone_at, notification_preferences.phone_verified_at),
    phone_number = case when receive_sms then null else notification_preferences.phone_number end,
    sms_consent_at = case when receive_sms and not coalesce(notification_preferences.sms_enabled, false)
                          then now() else notification_preferences.sms_consent_at end
  returning * into saved;

  return jsonb_build_object('email_enabled', saved.email_enabled, 'sms_enabled', saved.sms_enabled);
end;
$function$;
revoke all on function public.save_own_question_delivery_channels(boolean, boolean) from public, anon;
grant execute on function public.save_own_question_delivery_channels(boolean, boolean) to authenticated;

