create function family_private.protect_story_request_recipient_binding()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Ordinary request edits still work through the existing grants. Only the
  -- server may change the person binding after validating tree visibility.
  if new.recipient_person_id is distinct from old.recipient_person_id
    and current_user in ('anon', 'authenticated')
    and not (new.recipient_person_id is null and pg_trigger_depth() > 1) then
    raise insufficient_privilege;
  end if;
  return new;
end;
$$;

revoke execute on function family_private.protect_story_request_recipient_binding() from public, anon, authenticated;

create trigger restrict_story_request_recipient_binding
  before update of recipient_person_id on public.theme_memory_requests
  for each row execute function family_private.protect_story_request_recipient_binding();
