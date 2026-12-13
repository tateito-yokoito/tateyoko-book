-- The catalogue supplies both the wording and the identity for optional questions.
create or replace function public.select_versioned_book_extras(
  input_project_id uuid,
  input_question_ids text[],
  input_theme_code text default null
) returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  project public.book_projects%rowtype;
  candidate public.questions%rowtype;
  selected_id text;
  result uuid[] := '{}';
  assigned_id uuid;
  next_sequence integer;
  transition_order integer;
begin
  if auth.uid() is null or not public.book_milestone_allowed(input_project_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select * into project from public.book_projects where id=input_project_id for update;
  if not exists (select 1 from public.question_sets
      where id=project.base_question_set_id and code='koebook_20261214')
    or project.onboarding_status is distinct from 'completed'
    or exists (select 1 from public.book_work_manifests where book_project_id=project.id and confirmed_at is not null)
  then raise exception 'Book is not ready'; end if;
  if coalesce(cardinality(input_question_ids),0) not between 1 and 27
    or cardinality(input_question_ids)<>(select count(distinct id) from unnest(input_question_ids) ids(id))
  then raise exception 'Invalid selection'; end if;

  if input_theme_code is null then
    transition_order := 6;
  else
    select display_order into transition_order from public.chapters
      where id=input_theme_code and display_order between 1 and 6
        and id like 'ty_20261214_%' and is_active;
    if transition_order is null then raise exception 'Unknown theme'; end if;
  end if;

  if not exists (
    select 1 from public.user_questions where book_project_id=project.id and is_active
      and meta_json->>'curriculum_version'='koebook_20261214'
      and meta_json->>'question_role'='theme_main'
      and (input_theme_code is null or meta_json->>'theme_code'=input_theme_code)
  ) or exists (
    select 1 from public.user_questions where book_project_id=project.id and is_active
      and meta_json->>'curriculum_version'='koebook_20261214'
      and meta_json->>'question_role'='theme_main'
      and (input_theme_code is null or meta_json->>'theme_code'=input_theme_code)
      and coalesce(status,'pending') not in ('answered','skipped')
  ) then raise exception 'Complete the basic questions first'; end if;

  perform 1 from public.profiles where id=project.owner_user_id for update;
  select greatest(
    coalesce((select max(sequence_order) from public.user_questions where user_id=project.owner_user_id),0),
    coalesce((select max(sequence_order) from public.answers where user_id=project.owner_user_id),0)
  ) into next_sequence;

  foreach selected_id in array input_question_ids loop
    select * into candidate from public.questions where id=selected_id and is_active
      and meta_json->>'curriculum_version'='koebook_20261214'
      and meta_json->>'question_role'='theme_extra'
      and (input_theme_code is null or chapter_id=input_theme_code);
    if not found then raise exception 'Unknown question'; end if;

    select id into assigned_id from public.user_questions
      where book_project_id=project.id and question_id=candidate.id and is_active for update;
    if assigned_id is null then
      next_sequence := next_sequence + 1;
      insert into public.user_questions
        (user_id,book_project_id,question_id,sequence_order,chapter,chapter_title_snapshot,question_text_snapshot,status,is_active,meta_json)
      values (project.owner_user_id,project.id,candidate.id,next_sequence,candidate.chapter,
        candidate.chapter,candidate.content,'pending',true,candidate.meta_json)
      returning id into assigned_id;
    else
      if exists (select 1 from public.user_questions where id=assigned_id and status='answered')
        or exists (select 1 from public.answers where user_question_id=assigned_id)
      then continue; end if;
      update public.user_questions set status='pending' where id=assigned_id and status='skipped';
    end if;
    result := array_append(result,assigned_id);
  end loop;

  if cardinality(result) > 0 then
    update public.book_projects set theme_experience_state=coalesce(theme_experience_state,'{}') ||
      jsonb_build_object('pending_transition_order',transition_order,'pending_transition_phase','extra',
        'extra_question_ids',to_jsonb(result)) where id=project.id;
    if not public.family_managed(project.id) then
      update public.profiles set current_sequence=(select sequence_order from public.user_questions where id=result[1])
        where id=project.owner_user_id;
    end if;
  end if;
  return result;
end;
$$;

revoke all on function public.select_versioned_book_extras(uuid,text[],text) from public, anon;
grant execute on function public.select_versioned_book_extras(uuid,text[],text) to authenticated;
