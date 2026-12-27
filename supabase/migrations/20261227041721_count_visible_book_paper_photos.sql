begin;

-- Removing a photo from the BOOK keeps its private source. Only visible
-- attachments count toward the paper layout limit.
create function family_private.book_paper_photo_hidden(project_id uuid, answer_id uuid, media_id uuid, media_path text default null)
returns boolean language sql stable set search_path='' as $$
  select coalesce(
    (select coalesce((settings.paper_layout->'choices'->answer_id::text->'hiddenIds') ? media_id::text,false)
     from public.book_cover_settings settings where settings.book_project_id=project_id),
    (select coalesce((coalesce(d.doc->'coverSettings'->'paper_layout'->'choices',d.doc->'choices')
      ->(d.doc->'stories'->(a.sequence_order - 1)->>'id')->'hiddenIds') ? media_path,false)
     from book_studio.drafts d join public.answers a on a.book_project_id=d.project
     where d.project=project_id and a.id=answer_id and d.stage='released'),
    false);
$$;

revoke all on function family_private.book_paper_photo_hidden(uuid,uuid,uuid,text) from public,anon,authenticated;

do $migration$
declare
  definition text := pg_get_functiondef('public.enforce_story_three_photos()'::regprocedure);
  draft_where constant text := $p$and a.user_question_id = target_question and m.asset_type = 'photo')$p$;
  media_where constant text := $p$where m.answer_id = new.answer_id and m.asset_type = 'photo')$p$;
  media_entry constant text := $p$    if tg_table_name = 'media_assets' and to_jsonb(new)->>'asset_type' <> 'photo' then return new; end if;$p$;
begin
  if strpos(definition,draft_where)=0 or strpos(definition,media_where)=0 or strpos(definition,media_entry)=0 then
    raise exception 'Unexpected BOOK photo limit definition';
  end if;
  definition := replace(definition,draft_where,$p$and a.user_question_id = target_question and m.asset_type = 'photo'
                and not family_private.book_paper_photo_hidden(m.book_project_id,m.answer_id,m.id,m.storage_path))$p$);
  definition := replace(definition,media_where,$p$where m.answer_id = new.answer_id and m.asset_type = 'photo'
                and not family_private.book_paper_photo_hidden(m.book_project_id,m.answer_id,m.id,m.storage_path))$p$);
  execute replace(definition,media_entry,media_entry || $p$
    if tg_table_name = 'media_assets' then
      if (select count(*) from public.media_assets m where m.answer_id=new.answer_id and m.asset_type='photo')>=30 then
        raise exception 'Too many photos' using errcode='22023';
      end if;
      if family_private.book_paper_photo_hidden(new.book_project_id,new.answer_id,new.id,new.storage_path) then return new; end if;
    end if;$p$);

  definition := pg_get_functiondef('public.add_book_record_photo(uuid,uuid)'::regprocedure);
  if strpos(definition,$p$where m.answer_id=input_answer and m.asset_type='photo')$p$)=0
    or strpos(definition,$p$where r.answer_id=input_answer)>=3 then$p$)=0 then
    raise exception 'Unexpected record photo limit definition';
  end if;
  definition := replace(definition,$p$where m.answer_id=input_answer and m.asset_type='photo')$p$,
    $p$where m.answer_id=input_answer and m.asset_type='photo'
      and not family_private.book_paper_photo_hidden(m.book_project_id,m.answer_id,m.id,m.storage_path))$p$);
  execute replace(definition,$p$where r.answer_id=input_answer)>=3 then$p$,
    $p$where r.answer_id=input_answer and not family_private.book_paper_photo_hidden(project.id,r.answer_id,r.id))>=3
    or (select count(*) from family_private.book_record_photos r where r.answer_id=input_answer)>=30 then$p$);
  definition := pg_get_functiondef('public.book_record_photos_for_freeze(uuid,integer)'::regprocedure);
  if strpos(definition,$p$where r.book_project_id=input_project and public.book_answer_can_be_included(r.answer_id);$p$)=0 then
    raise exception 'Unexpected record photo freeze preparation definition';
  end if;
  execute replace(definition,$p$where r.book_project_id=input_project and public.book_answer_can_be_included(r.answer_id);$p$,
    $p$where r.book_project_id=input_project and public.book_answer_can_be_included(r.answer_id)
      and not family_private.book_paper_photo_hidden(r.book_project_id,r.answer_id,r.id);$p$);

  definition := pg_get_functiondef('family_private.freeze_selected_book_record_photos()'::regprocedure);
  if strpos(definition,$p$    where not exists($p$)=0
    or strpos(definition,$p$and r.answer_id=any(w.answer_ids);$p$)=0 then
    raise exception 'Unexpected record photo freeze definition';
  end if;
  definition := replace(definition,$p$    where not exists($p$,
    $p$    where not family_private.book_paper_photo_hidden(r.book_project_id,r.answer_id,r.id) and not exists($p$);
  execute replace(definition,$p$and r.answer_id=any(w.answer_ids);$p$,
    $p$and r.answer_id=any(w.answer_ids)
    where not family_private.book_paper_photo_hidden(r.book_project_id,r.answer_id,r.id);$p$);
end $migration$;

commit;
