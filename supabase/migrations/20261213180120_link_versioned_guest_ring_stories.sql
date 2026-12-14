-- Keep the family profile's existing three-question entry on childhood_v1.
-- A guest session brought over from the HP keeps its own questions and text.
create function family_private.guest_trial_question_at_slot(version text, slot integer)
returns text language sql immutable set search_path='' as $$
  select case when version='koebook_20261214' then
    (array['BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES'])[slot]
  else 'TY_TRIAL_CHILDHOOD0' || slot::text end
$$;
revoke all on function family_private.guest_trial_question_at_slot(text,integer) from public,anon,authenticated;

insert into public.person_story_question_map (story_question_key, book_question_id)
select q.id,q.id from public.questions q
where q.id in ('BOOK_20261214_OPENING_DAILY_JOY','BOOK_20261214_CHILDHOOD_HOME','BOOK_20261214_FAMILY_MEMORIES')
on conflict (story_question_key) do nothing;

do $migration$
declare
  source text;
  entry regprocedure;
  id_check constant text := $old$a.question_id='TY_TRIAL_CHILDHOOD0' || slot_no::text$old$;
  old_insert constant text := $old$case slot_no$old$;
  old_replace constant text := $old$question_key='TY_TRIAL_CHILDHOOD0' || existing_story.question_slot::text,
      question_text=case existing_story.question_slot$old$;
begin
  entry := 'public.save_guest_trial_to_ring_internal(text,uuid,smallint)'::regprocedure;
  source := pg_get_functiondef(entry);
  if strpos(source,id_check)=0 or strpos(source,old_insert)=0
    or strpos(source,'update public.family_free_stories set body=item.transcript')=0 then
    raise exception 'Unexpected ring trial save definition';
  end if;
  source := replace(source,id_check,
    'a.question_id=family_private.guest_trial_question_at_slot(trial.question_version,slot_no)');
  source := replace(source,old_insert,
    'case when trial.question_version=''koebook_20261214'' then (select q.content from public.questions q where q.id=item.question_id) else case slot_no');
  source := replace(source,$old$else 'その頃、どんな遊びが好きでしたか？' end,$old$,
    $new$else 'その頃、どんな遊びが好きでしたか？' end end,$new$);
  source := replace(source,'update public.family_free_stories set body=item.transcript,',
    $new$update public.family_free_stories set body=item.transcript,
          question_key=case when trial.question_version='koebook_20261214' then item.question_id else question_key end,
          question_text=case when trial.question_version='koebook_20261214'
            then (select q.content from public.questions q where q.id=item.question_id) else question_text end,$new$);
  execute source;

  entry := 'public.replace_guest_trial_ring_stories_internal(text,uuid)'::regprocedure;
  source := pg_get_functiondef(entry);
  if strpos(source,id_check)=0 or strpos(source,old_replace)=0 then
    raise exception 'Unexpected ring trial replacement definition';
  end if;
  source := replace(source,id_check,
    'a.question_id=family_private.guest_trial_question_at_slot(trial.question_version,slot_no)');
  source := replace(source,old_replace,
    $new$question_key=family_private.guest_trial_question_at_slot(trial.question_version,existing_story.question_slot),
      question_text=case when trial.question_version='koebook_20261214' then
        (select q.content from public.questions q where q.id=family_private.guest_trial_question_at_slot(trial.question_version,existing_story.question_slot))
      else case existing_story.question_slot$new$);
  source := replace(source,$old$else 'その頃、どんな遊びが好きでしたか？' end,$old$,
    $new$else 'その頃、どんな遊びが好きでしたか？' end end,$new$);
  execute source;
end;
$migration$;
