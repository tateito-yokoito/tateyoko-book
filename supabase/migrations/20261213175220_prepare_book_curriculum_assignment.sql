-- New entries read the live default at creation. Existing assigned rows are
-- returned by the original functions before the default lookup.
do $migration$
declare
  definition text;
  entry regprocedure;
begin
  foreach entry in array array[
    'public.create_child_led_family_story(text,text,uuid)'::regprocedure,
    'public.family_place_prepare_book_purchase(uuid,uuid)'::regprocedure
  ] loop
    definition := pg_get_functiondef(entry);
    if position($clause$qs.code = 'tateito_yokoito_standard_v2'$clause$ in definition) > 0 then
      execute replace(definition, $clause$qs.code = 'tateito_yokoito_standard_v2'$clause$,
        'qs.is_default and qs.product_type = ''koebook''');
    elsif position($clause$code='tateito_yokoito_standard_v2'$clause$ in definition) > 0 then
      execute replace(definition, $clause$code='tateito_yokoito_standard_v2'$clause$,
        'is_default and product_type = ''koebook''');
    else
      raise exception 'Unexpected question-set lookup in %', entry;
    end if;
  end loop;
end;
$migration$;

-- The new curriculum's first main question is sequence 4. All existing
-- exception conditions for the old introductory flow remain in force.
do $migration$
declare
  definition text;
  entry regprocedure;
begin
  foreach entry in array array[
    'public.guard_experience_content_write()'::regprocedure,
    'family_private.save_book_recording(uuid,bigint,text,text,text,text,text,text,text[],boolean,boolean,boolean)'::regprocedure
  ] loop
    definition := pg_get_functiondef(entry);
    if position('q.sequence_order>4' in definition) = 0 then
      raise exception 'Unexpected experience start condition in %', entry;
    end if;
    execute replace(definition, 'q.sequence_order>4',
      '(q.sequence_order>4 or (q.sequence_order=4 and q.meta_json->>''curriculum_version''=''koebook_20261214''))');
  end loop;
end;
$migration$;
