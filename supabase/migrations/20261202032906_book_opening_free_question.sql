-- An optional, independent answer belonging to the opening chapter of one BOOK.
create or replace function public.select_opening_free_question(input_book_project_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  b public.book_projects%rowtype;
  result uuid;
  catalog_seq integer;
  project_seq integer;
  prompt constant text := '「はじめの会話」について気ままに語る';
  catalog_id constant text := 'BOOK_OPTIONAL_OPENING_FREE';
begin
  select * into b from public.book_projects where id=input_book_project_id for update;
  if auth.uid() is null or b.id is null or b.status <> 'active'
    or not coalesce(public.experience_data_allowed(b.id,true),false)
    or not (coalesce(public.book_milestone_allowed(b.id),false) or exists (
      select 1 from public.project_supporters s where s.book_project_id=b.id and s.supporter_user_id=auth.uid()
        and s.status='active' and s.can_edit_book_text and s.meta_json->>'support_role' in ('facilitator','co_manager')))
    or exists(select 1 from public.book_work_manifests where book_project_id=b.id and confirmed_at is not null)
  then raise exception 'Production access required' using errcode='42501'; end if;
  if not exists(select 1 from public.user_questions where book_project_id=b.id and is_active
      and meta_json->>'onboarding_group'='starting_conversation' and question_id<>catalog_id)
    or exists(select 1 from public.user_questions q where q.book_project_id=b.id and q.is_active
      and q.meta_json->>'onboarding_group'='starting_conversation' and q.question_id<>catalog_id
      and q.status not in ('answered','skipped') and not exists(select 1 from public.answers a where a.user_question_id=q.id))
  then raise exception 'Finish opening conversation first'; end if;
  select id into result from public.user_questions where book_project_id=b.id and question_id=catalog_id and is_active;
  if result is not null then return result; end if;
  perform 1 from public.profiles where id=b.owner_user_id for update;
  lock table public.questions in share row exclusive mode;
  select coalesce(max(sequence_order),0)+1 into catalog_seq from public.questions;
  -- Keep the optional catalog entry out of default project seeding.
  insert into public.questions(id,sequence_order,chapter,content,is_active,meta_json)
    values(catalog_id,catalog_seq,'はじめの会話',prompt,false,'{"flow_type":"story","question_role":"opening_free"}')
    on conflict(id) do nothing;
  select coalesce(max(sequence_order),0)+1 into project_seq from public.user_questions where user_id=b.owner_user_id;
  insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,chapter,chapter_title_snapshot,
    question_text_snapshot,status,is_active,meta_json)
    values(b.owner_user_id,b.id,catalog_id,project_seq,'はじめの会話','はじめの会話',prompt,'pending',true,
      '{"flow_type":"story","question_role":"opening_free","onboarding_group":"starting_conversation","theme_extra_id":"opening-free","include_in_story_list":true,"include_in_book_body":true}')
    returning id into result;
  return result;
end;
$$;
revoke all on function public.select_opening_free_question(uuid) from public,anon;
grant execute on function public.select_opening_free_question(uuid) to authenticated;
