-- A photo-only answer has no existing paragraph to protect when adding its
-- first recording. Keep the exact prefix check for answers that have text.
do $migration$
declare
  definition text := pg_get_functiondef(
    'family_private.save_book_recording(uuid,bigint,text,text,text,text,text,text,text[],boolean,boolean,boolean)'::regprocedure
  );
  previous_guard constant text := $guard$if not input_allow_rewrite and left(input_body,length(old_body)+2) <> old_body || E'\n\n' then$guard$;
  revised_guard constant text := $guard$if old_body <> '' and not input_allow_rewrite and left(input_body,length(old_body)+2) <> old_body || E'\n\n' then$guard$;
begin
  if strpos(definition, revised_guard) > 0 then
    return;
  end if;
  if length(definition) - length(replace(definition, previous_guard, '')) <> length(previous_guard) then
    raise exception 'Unexpected BOOK recording append guard';
  end if;
  execute replace(definition, previous_guard, revised_guard);
end;
$migration$;
