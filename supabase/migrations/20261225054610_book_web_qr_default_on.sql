begin;

-- Keep saved choices and confirmed editions. Only new settings use this default.
alter table public.book_cover_settings
  alter column include_web_book_qr set default true;

-- An interview handoff sets the column explicitly. Match the database
-- default when the production draft still has no saved preference.
do $migration$
declare
  definition text := pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
  previous text := 'coalesce(cover.include_web_book_qr,false)';
  updated text := 'coalesce(cover.include_web_book_qr,true)';
begin
  if (length(definition) - length(replace(definition, previous, ''))) <> length(previous) then
    raise exception 'Unexpected studio handoff QR default';
  end if;
  execute replace(definition, previous, updated);
end
$migration$;

commit;
