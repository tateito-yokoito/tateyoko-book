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

  insert into public.notification_preferences (user_id, email_enabled, sms_enabled, sms_consent_at)
  values (account_id, coalesce(receive_email, true), coalesce(receive_sms, false),
          case when receive_sms then now() end)
  on conflict (user_id) do update set
    email_enabled = coalesce(receive_email, notification_preferences.email_enabled),
    sms_enabled = coalesce(receive_sms, notification_preferences.sms_enabled),
    sms_consent_at = case when receive_sms and not coalesce(notification_preferences.sms_enabled, false)
                          then now() else notification_preferences.sms_consent_at end
  returning * into saved;

  return jsonb_build_object('email_enabled', saved.email_enabled, 'sms_enabled', saved.sms_enabled);
end;
$function$;
revoke all on function public.save_own_question_delivery_channels(boolean, boolean) from public, anon;
grant execute on function public.save_own_question_delivery_channels(boolean, boolean) to authenticated;

do $migration$
declare definition text;
begin
  definition := pg_get_functiondef('public.get_due_question_deliveries_v2()'::regprocedure);
  if strpos(definition, 'profile.email,') = 0
     or strpos(definition, 'preference.phone_number,') = 0
     or strpos(definition, 'join public.profiles profile on profile.id = ns.user_id') = 0 then
    raise exception 'Scheduled delivery definition changed';
  end if;
  -- Keep the previously verified SMS destination for accounts that have yet to
  -- confirm a login phone. Once one exists, use it exclusively.
  definition := replace(definition, 'profile.email,', '(case when account.email_confirmed_at is not null then account.email::text end) as email,');
  definition := replace(definition, 'preference.phone_number,', '(case when account.phone_confirmed_at is not null and length(account.phone) > 0 then ''+'' || ltrim(account.phone, ''+'') when preference.phone_verified_at is not null then preference.phone_number end) as phone_number,');
  definition := replace(definition, 'btrim(profile.email)', 'btrim(case when account.email_confirmed_at is not null then account.email::text end)');
  definition := replace(definition, 'btrim(preference.phone_number)', 'btrim(case when account.phone_confirmed_at is not null and length(account.phone) > 0 then account.phone when preference.phone_verified_at is not null then preference.phone_number end)');
  definition := replace(definition, 'join public.profiles profile on profile.id = ns.user_id',
    'join public.profiles profile on profile.id = ns.user_id join auth.users account on account.id = ns.user_id');
  execute definition;

  definition := pg_get_functiondef('public.save_project_notification_schedules(uuid, jsonb)'::regprocedure);
  if strpos(definition, 'email_enabled = true,') > 0 then
    execute replace(definition, 'email_enabled = true,', '');
  end if;

  definition := pg_get_functiondef('public.get_admin_retry_question_delivery_for_worker(uuid)'::regprocedure);
  if strpos(definition, 'coalesce(qdl.recipient_email, profile.email, account.email)') = 0
     or strpos(definition, 'coalesce(qdl.recipient_phone, preference.phone_number)') = 0
     or strpos(definition, 'and qdl.delivery_channel in (''email'', ''sms'', ''line'')') = 0 then
    raise exception 'Question delivery retry definition changed';
  end if;
  definition := replace(definition, 'coalesce(qdl.recipient_email, profile.email, account.email)',
    'case when account.email_confirmed_at is not null then account.email::text end');
  definition := replace(definition, 'coalesce(qdl.recipient_phone, preference.phone_number)',
    'case when account.phone_confirmed_at is not null and length(account.phone) > 0 then ''+'' || ltrim(account.phone, ''+'') when preference.phone_verified_at is not null then preference.phone_number end');
  execute replace(definition, 'and qdl.delivery_channel in (''email'', ''sms'', ''line'')', 
    'and ((qdl.delivery_channel = ''email'' and coalesce(preference.email_enabled, true) and account.email_confirmed_at is not null and length(account.email) > 0)
      or (qdl.delivery_channel = ''sms'' and preference.sms_enabled and ((account.phone_confirmed_at is not null and length(account.phone) > 0) or (preference.phone_verified_at is not null and nullif(preference.phone_number, '''') is not null)))
      or qdl.delivery_channel = ''line'')');
end;
$migration$;
