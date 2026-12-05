begin;
do $migration$
declare
  signature regprocedure;
  definition text;
  old_assignment constant text := 'email_enabled = true,';
begin
  foreach signature in array array[
    'public.save_project_notification_schedules(uuid,jsonb)'::regprocedure,
    'public.save_own_sms_delivery_setting(boolean)'::regprocedure
  ]
  loop
    definition := pg_get_functiondef(signature);
    if (length(definition) - length(replace(definition, old_assignment, ''))) <> length(old_assignment) then
      raise exception 'Unexpected email defaults in %', signature;
    end if;
    execute replace(definition, old_assignment, '');
  end loop;
end;
$migration$;
commit;
