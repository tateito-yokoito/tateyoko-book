begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
  paper_init constant text := $old$paper:='{"version":"photo-first-v1","choices":{}}'::jsonb;$old$;
  qr_value constant text := 'coalesce(cover.include_web_book_qr,true)';
begin
  if strpos(definition, paper_init) = 0 or strpos(definition, qr_value) = 0 then
    raise exception 'Unexpected studio handoff QR or paper configuration';
  end if;

  -- Carry the explicit choice along with the remapped photo layout.
  definition := replace(definition, paper_init, paper_init || $sql$
    if jsonb_typeof(cover.paper_layout->'webBookQrChoice') = 'boolean' then
      paper := jsonb_set(paper, '{webBookQrChoice}', cover.paper_layout->'webBookQrChoice');
    end if;
  $sql$);
  execute replace(definition, qr_value, $sql$
    case when jsonb_typeof(paper->'webBookQrChoice') = 'boolean'
      then (paper->>'webBookQrChoice')::boolean else true end
  $sql$);
end
$migration$;

commit;
