begin;

-- Store book-only prose on the answer so existing per-answer visibility
-- applies. Cover settings are visible to people who may not read every answer.
create function public.save_book_paper_story(p uuid, target uuid, change jsonb, expected jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  answer public.answers%rowtype;
  edit jsonb;
  confirmed timestamptz;
begin
  perform public.book_story_text_edit_context(p, target);
  perform 1 from public.book_projects where id=p for update;
  select confirmed_at into confirmed from public.book_work_manifests where book_project_id=p for update;
  if confirmed is not null or exists (
    select 1 from public.commerce_orders where book_project_id=p and status='checkout_pending'
      and metadata->>'order_kind'='initial_completion'
  ) then raise exception '完成または決済の手続き中は編集できません' using errcode='55000'; end if;

  select * into answer from public.answers where id=target and book_project_id=p for update;
  if answer.id is null or public.book_answer_can_be_included(answer.id) is distinct from true then
    raise exception 'この語りは編集できません' using errcode='42501';
  end if;
  if (answer.meta_json->'book_story_edit') is distinct from nullif(expected,'null'::jsonb) then
    raise exception 'この語りは別の画面で更新されました。BOOKを開き直してください' using errcode='40001';
  end if;
  if jsonb_typeof(change->'body') is distinct from 'string'
    or jsonb_typeof(change->'question') is distinct from 'string'
    or jsonb_typeof(change->'includeAudio') is distinct from 'boolean'
    or length(btrim(change->>'body')) not between 1 and 20000
    or length(btrim(change->>'question')) not between 1 and 200 then
    raise exception '見出し、本文、音声掲載を確認してください' using errcode='22023';
  end if;
  edit := jsonb_build_object('question',btrim(change->>'question'),'body',btrim(change->>'body'),
    'includeAudio',change->'includeAudio');
  update public.answers set meta_json=coalesce(meta_json,'{}'::jsonb)||jsonb_build_object('book_story_edit',edit)
    where id=answer.id and book_project_id=p;
  return edit;
end;
$$;

revoke all on function public.save_book_paper_story(uuid,uuid,jsonb,jsonb) from public, anon;
grant execute on function public.save_book_paper_story(uuid,uuid,jsonb,jsonb) to authenticated;

-- Apply the BOOK-only draft to the frozen edition. The interview answers and
-- original media remain available under their existing permissions.
create function family_private.freeze_book_story_edits(snapshot jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  paper jsonb := snapshot#>'{cover,paper_layout}';
  answer_edits jsonb;
  headings jsonb;
  question_edits jsonb;
begin
  select coalesce(jsonb_object_agg(answer->>'id', edit), '{}'::jsonb),
         coalesce(jsonb_object_agg(answer->>'id',
           coalesce(paper->'storyHeadings'->(answer->>'id'), '{}'::jsonb)
             || jsonb_build_object('question', btrim(edit->>'question')))
           filter (where jsonb_typeof(paper->'storyHeadings'->(answer->>'id')) = 'object'
             and jsonb_typeof(edit->'question') = 'string' and length(btrim(edit->>'question')) between 1 and 200), '{}'::jsonb),
         coalesce(jsonb_object_agg(answer->>'user_question_id', btrim(edit->>'question') order by position)
           filter (where nullif(answer->>'user_question_id', '') is not null
             and jsonb_typeof(edit->'question') = 'string'
             and length(btrim(edit->>'question')) between 1 and 200), '{}'::jsonb)
    into answer_edits, headings, question_edits
    from jsonb_array_elements(snapshot->'answers') with ordinality as a(answer,position)
    cross join lateral (select answer#>'{meta_json,book_story_edit}' as edit) selected
    where jsonb_typeof(edit) = 'object';
  if answer_edits = '{}'::jsonb then return snapshot; end if;

  snapshot := jsonb_set(snapshot, '{answers}', (
    select coalesce(jsonb_agg(case
      when jsonb_typeof(edit->'body') = 'string' and length(btrim(edit->>'body')) between 1 and 20000
        then (answer #- '{meta_json,book_story_edit}') || jsonb_build_object('transcript_edited', btrim(edit->>'body'))
      else answer #- '{meta_json,book_story_edit}' end order by position), '[]'::jsonb)
    from jsonb_array_elements(snapshot->'answers') with ordinality as a(answer,position)
    cross join lateral (select answer_edits->(answer->>'id') as edit) selected
  ));

  snapshot := jsonb_set(snapshot, '{questions}', (
    select coalesce(jsonb_agg(case when question_edits ? (question->>'id')
      then question || jsonb_build_object('custom_question_text', question_edits->(question->>'id'))
      else question end order by position), '[]'::jsonb)
    from jsonb_array_elements(snapshot->'questions') with ordinality as q(question,position)
  ));

  snapshot := jsonb_set(snapshot, '{media}', (
    select coalesce(jsonb_agg(media order by position), '[]'::jsonb)
    from jsonb_array_elements(snapshot->'media') with ordinality as m(media,position)
    where not (media->>'asset_type' = 'audio'
      and (answer_edits->(media->>'answer_id')->'includeAudio') is not distinct from 'false'::jsonb)
  ));

  -- Operations corrections in the frozen edition continue to use the existing
  -- transcript field. The draft overrides must not mask later corrections.
  paper := jsonb_set(coalesce(paper, '{}'::jsonb), '{storyHeadings}',
    coalesce(paper->'storyHeadings', '{}'::jsonb) || headings);
  return jsonb_set(snapshot, '{cover,paper_layout}', paper);
end;
$$;

revoke all on function family_private.freeze_book_story_edits(jsonb) from public, anon, authenticated;

do $migration$
declare
  signature regprocedure;
  definition text;
  anchor text;
begin
  foreach signature in array array[
    'public.prepare_book_order_work(uuid)'::regprocedure,
    'public.confirm_book_work(uuid,integer,boolean)'::regprocedure
  ] loop
    definition := pg_get_functiondef(signature);
    anchor := case when signature = 'public.prepare_book_order_work(uuid)'::regprocedure
      then '  insert into public.book_order_work_snapshots(order_id,book_project_id,work_manifest_id,work_revision,snapshot,source_sha256)'
      else '  update public.book_work_manifests set snapshot=payload,' end;
    if strpos(definition, anchor) = 0 then
      raise exception 'Unexpected BOOK snapshot path: %', signature;
    end if;
    execute replace(definition, anchor,
      '  payload := family_private.freeze_book_story_edits(payload);' || chr(10) || anchor);
  end loop;

  definition := pg_get_functiondef('public.studio_release(uuid,integer,uuid)'::regprocedure);
  anchor := '     released_answers:=released_answers||jsonb_build_object(old_story_id,aid);';
  if strpos(definition, anchor) = 0 then
    raise exception 'Unexpected studio handoff story mapping';
  end if;
  execute replace(definition, anchor, anchor || $sql$
     if jsonb_typeof(cover.paper_layout->'storyEdits'->old_story_id) = 'object' then
       update public.answers set meta_json=coalesce(meta_json,'{}'::jsonb)
         || jsonb_build_object('book_story_edit',cover.paper_layout->'storyEdits'->old_story_id)
       where id=aid and book_project_id=pid;
     end if;
$sql$);
end;
$migration$;

commit;
