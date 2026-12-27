begin;

-- The handoff creates new answer and media IDs from the private studio draft.
-- Reuse the existing authorized handoff and extend its mapping by storage path.
do $migration$
declare
  definition text := pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
  anchor constant text := $old$   if jsonb_typeof(choice->'photoIds')='array' then
$old$;
  size_anchor constant text := $old$   if old_story_id is not null then
     released_answers:=released_answers||jsonb_build_object(old_story_id,aid);
   end if;$old$;
begin
  if strpos(definition, anchor) = 0 or strpos(definition, size_anchor) = 0 then
    raise exception 'Unexpected studio handoff photo mapping';
  end if;
  definition := replace(definition, size_anchor, size_anchor || $sql$
   select coalesce(jsonb_object_agg(a.id::text, cover.paper_layout->'photoSizes'->a.storage_path), '{}'::jsonb)
     into photo_ids
   from public.media_assets a
   where a.answer_id=aid and a.asset_type='photo' and (cover.paper_layout->'photoSizes') ? a.storage_path;
   if photo_ids <> '{}'::jsonb then
     paper:=jsonb_set(paper, '{photoSizes}', coalesce(paper->'photoSizes','{}'::jsonb)||photo_ids);
   end if;
$sql$);
  execute replace(definition, anchor, $sql$
   if jsonb_typeof(choice->'order')='array' then
     paper:=jsonb_set(paper,array['choices',aid::text],
       jsonb_build_object(
         'variant',choice->>'variant',
         'order',coalesce((
           select jsonb_agg(a.id order by source.position)
           from jsonb_array_elements_text(choice->'order') with ordinality source(path,position)
           join public.media_assets a on a.answer_id=aid and a.asset_type='photo' and a.storage_path=source.path
         ),'[]'::jsonb),
         'photoIds',coalesce((
           select jsonb_agg(a.id order by source.position)
           from jsonb_array_elements_text(choice->'photoIds') with ordinality source(path,position)
           join public.media_assets a on a.answer_id=aid and a.asset_type='photo' and a.storage_path=source.path
         ),'[]'::jsonb),
         'hiddenIds',coalesce((
           select jsonb_agg(a.id order by source.position)
           from jsonb_array_elements_text(choice->'hiddenIds') with ordinality source(path,position)
           join public.media_assets a on a.answer_id=aid and a.asset_type='photo' and a.storage_path=source.path
         ),'[]'::jsonb),
         'adjustments',coalesce((
           select jsonb_object_agg(a.id::text, choice->'adjustments'->a.storage_path)
           from public.media_assets a
           where a.answer_id=aid and a.asset_type='photo' and (choice->'adjustments') ? a.storage_path
         ),'{}'::jsonb)
       ));
   elsif jsonb_typeof(choice->'photoIds')='array' then
$sql$);
end $migration$;

commit;
