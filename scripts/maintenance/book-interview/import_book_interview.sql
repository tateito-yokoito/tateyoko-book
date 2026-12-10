-- One-book, transactional import. Use the target project's approved DB operator.
-- Bind book_import_config and book_import_payload before this block.
do $book_import$
declare
  cfg jsonb := current_setting('app.book_import_config')::jsonb;
  stories jsonb := current_setting('app.book_import_payload')::jsonb;
  project_id uuid := (cfg->>'project_id')::uuid;
  actor_id uuid := (cfg->>'owner_id')::uuid;
  subject_id uuid := (cfg->>'subject_id')::uuid;
  batch uuid := (cfg->>'batch_id')::uuid;
  prefix text := cfg->>'prefix';
  book public.book_projects%rowtype;
  selection public.book_work_manifests%rowtype;
  candidate public.user_questions%rowtype;
  item jsonb;
  story_answer_id uuid;
  preferred uuid;
  added_question_id uuid;
  resolution text;
  object_path text;
  original_answers jsonb;
  before_questions int;
  inserted_ids uuid[] := array[]::uuid[];
  new_ids uuid[] := array[]::uuid[];
  old_ids uuid[];
  selected_ids uuid[];
  inserted int := 0;
  reused int := 0;
  titled int := 0;
  row_exists boolean;
begin
  perform set_config('request.jwt.claim.sub', actor_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',actor_id,'role','authenticated')::text, true);
  perform pg_advisory_xact_lock(hashtextextended(project_id::text, 0));
  select p.* into strict book from public.book_projects p
    where p.id=project_id and p.owner_user_id=actor_id and p.subject_person_id=subject_id
      and p.status='active' and p.access_status in ('paid','gifted','legacy') for update;
  if not public.book_question_preparation_allowed(project_id) then
    raise exception 'The project is not editable by the designated book owner';
  end if;

  select w.* into selection from public.book_work_manifests w
    where w.book_project_id=project_id for update;
  if selection.confirmed_at is not null then raise exception 'This book has been confirmed'; end if;
  select coalesce(jsonb_object_agg(a.id::text,to_jsonb(a)),'{}'::jsonb) into original_answers
    from public.answers a where a.book_project_id=project_id and a.meta_json->>'interview_batch' is distinct from batch::text;
  old_ids:=coalesce(selection.answer_ids,array[]::uuid[]);
  select count(*) into before_questions from public.user_questions q where q.book_project_id=project_id;
  if jsonb_typeof(stories)<>'array' or jsonb_array_length(stories)=0 then raise exception 'No approved stories'; end if;
  if prefix is null or prefix not like actor_id::text||'/'||project_id::text||'/%' then
    raise exception 'Invalid storage batch prefix';
  end if;

  -- Validate all real objects first. Registration never fabricates storage objects.
  for item in select value from jsonb_array_elements(stories)
  loop
    if item->>'file' !~ '^[0-9]{2,4}-[a-f0-9-]{36}\.m4a$'
      or (item->>'bytes')::bigint<=0
      or coalesce(length(btrim(item->>'body')),0)=0
      or coalesce(length(btrim(item->>'title')),0)<4 then raise exception 'Invalid story manifest data'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id='audio'
      and o.name=prefix||'/'||(item->>'file') and (o.metadata->>'size')::bigint = (item->>'bytes')::bigint)
    then raise exception 'Missing or incomplete audio file: %',item->>'file'; end if;
  end loop;

  for item in select value from jsonb_array_elements(stories)
  loop
    story_answer_id := (item->>'answer_id')::uuid;
    preferred := (item->>'preferred_question_id')::uuid;
    object_path := prefix||'/'||(item->>'file');
    select exists(select 1 from public.answers a where a.id=story_answer_id) into row_exists;
    if row_exists then
      if not exists(select 1 from public.answers a join public.media_assets m on m.answer_id=a.id
        where a.id=story_answer_id and a.book_project_id=project_id and a.subject_person_id=subject_id
          and a.meta_json->>'interview_batch'=batch::text and m.storage_path=object_path) then
        raise exception 'Conflicting previously saved story';
      end if;
      new_ids := array_append(new_ids,story_answer_id);
      continue;
    end if;

    candidate:=null;
    if preferred is not null then
      select q.* into strict candidate from public.user_questions q
        where q.id=preferred and q.book_project_id=project_id and q.user_id=actor_id and q.is_active
          and q.meta_json->>'theme_code'=item->>'theme_code'
          and q.meta_json->>'include_in_book_body'='true';
    end if;
    if preferred is null or item->>'ordering'='title_for_order' or exists(select 1 from public.answers a
        where a.book_project_id=project_id and (a.user_question_id=candidate.id
          or (a.user_id=actor_id and a.sequence_order=candidate.sequence_order))) then
      resolution:=case when preferred is null then 'story_title' when item->>'ordering'='title_for_order'
        then 'story_title_for_order' else 'story_title_to_preserve_existing' end;
      added_question_id:=public.add_custom_story_question(project_id,item->>'title',item->>'theme','end');
      select q.* into strict candidate from public.user_questions q where q.id=added_question_id;
      update public.user_questions q
        set meta_json=q.meta_json||jsonb_build_object('theme_code',item->>'theme_code','theme_label',item->>'theme',
            'theme_order',(item->>'theme_order')::int,'include_in_book_body',true,'include_in_story_list',true)
        where q.id=candidate.id;
      titled:=titled+1;
    else
      resolution:='existing_question_id';
      perform public.adjust_book_question(project_id,candidate.id,item->>'title',
        coalesce(candidate.custom_question_text,candidate.question_text_snapshot));
      reused:=reused+1;
    end if;

    insert into public.answers(id,user_id,book_project_id,speaker_person_id,subject_person_id,user_question_id,
      question_id,sequence_order,transcript_raw,transcript_clean,transcript_readable,transcript_edited,
      selected_style,text_revision,access_override,meta_json)
    values(story_answer_id,actor_id,project_id,subject_id,subject_id,candidate.id,candidate.question_id,
      candidate.sequence_order,item->>'body',item->>'body',item->>'body',item->>'body','readable',1,'inherit',
      jsonb_build_object('interview_batch',batch,'story_origin','question','print_title',item->>'title',
        'main_response_format','audio','user_question_id',candidate.id,'interview_source_ranges',item->'spans',
        'preferred_user_question_id',preferred,'interview_route',resolution));
    insert into public.answer_text_versions(answer_id,user_id,text_revision,body,reason)
      values(story_answer_id,actor_id,1,item->>'body','initial');
    update public.user_questions q set status='answered',answered_at=coalesce(q.answered_at,now()) where q.id=candidate.id;
    insert into public.media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,storage_path,meta_json)
      values(story_answer_id,actor_id,book.family_id,project_id,subject_id,'audio',object_path,
        jsonb_build_object('part',1,'total_parts',1,'duration_seconds',(item->>'seconds')::numeric,
          'audio_purpose','answer','source_ranges',item->'spans','bytes_sha256',item->>'sha256'));
    if public.family_ring_book_editor_allowed(story_answer_id) is distinct from true then
      raise exception 'The saved answer is unavailable to the production owner through Nenrin';
    end if;
    inserted:=inserted+1;
    inserted_ids:=array_append(inserted_ids,story_answer_id);
    new_ids:=array_append(new_ids,story_answer_id);
  end loop;

  if original_answers is distinct from (select coalesce(jsonb_object_agg(a.id::text,to_jsonb(a)),'{}'::jsonb)
    from public.answers a where a.book_project_id=project_id and a.meta_json->>'interview_batch' is distinct from batch::text)
  then raise exception 'Pre-existing answers changed'; end if;
  if cardinality(new_ids)<>(select count(distinct id) from unnest(new_ids) id)
    or cardinality(new_ids)<>jsonb_array_length(stories) then raise exception 'Incomplete batch'; end if;
  -- Retrying an approved batch must not reorder or reselect a story the
  -- narrator or editor already moved or excluded in the production UI.
  selected_ids:=old_ids||inserted_ids;
  if selected_ids is distinct from old_ids then
    perform public.save_book_selection(project_id,selected_ids,coalesce(selection.revision,0));
  end if;
  perform set_config('app.book_import_result',jsonb_build_object('inserted',inserted,'existing_question',reused,
    'title',titled,'before_questions',before_questions,'selected',cardinality(selected_ids),'book_confirmed',false)::text,true);
end
$book_import$;
select current_setting('app.book_import_result')::jsonb as result;
