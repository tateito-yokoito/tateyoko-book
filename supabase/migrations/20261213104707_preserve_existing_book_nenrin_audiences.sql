begin;

-- Until the narrator opts in from BOOK, preserve existing year-ring media
-- and edition visibility, including records with historical lock combinations.
create or replace function public.family_ring_can_read_answer(input_answer_id uuid)
returns boolean language sql volatile security definer
set search_path=public,auth as $$
  select public.family_place_access_allowed() and exists (
    select 1 from public.answers a
    join public.book_projects p on p.id=a.book_project_id
    join public.persons subject on subject.id=a.subject_person_id
    join public.families family on family.id=subject.family_id
    left join public.family_ring_story_editions e on e.answer_id=a.id
    where a.id=input_answer_id and a.subject_person_id=p.subject_person_id
      and public.experience_data_allowed(a.book_project_id,false)
      and (family_private.book_nenrin_scope_allows(p.id) is null
        or public.family_ring_answer_readable(a.id))
      and (family_private.book_nenrin_shared_answer(a.id,p.id)
        or family_private.family_ring_book_editor_delegate(a.id,a.book_project_id) or (
        (public.family_ring_is_self(a.subject_person_id)
        or coalesce(e.visibility,case when a.access_override='private_forever'
          then 'private' else 'family' end)='family')
      and (family.owner_user_id=auth.uid()
        or public.family_ring_is_self(a.subject_person_id)
        or public.person_story_co_manager_allowed(a.subject_person_id)))));
$$;

create or replace function public.family_ring_edited_stories(input_person_id uuid)
returns table(answer_id uuid,book_project_id uuid,question_id uuid,
  question_text text,chapter text,body text,visibility text,revision bigint)
language sql stable security definer set search_path=public,auth as $$
  select e.answer_id,e.book_project_id,q.id,
    coalesce(q.question_text_snapshot,q.custom_question_text,base_q.content,'人生の語り'),
    coalesce(q.chapter,base_q.chapter,'その他の語り'),e.body,
    case when family_private.book_nenrin_scope_allows(p.id) is not null
      and (a.access_override='private_forever' or a.answer_personal_only) then 'private'
      else e.visibility end,e.revision
  from public.family_ring_story_editions e
  join public.answers a on a.id=e.answer_id
  left join public.user_questions q on q.id=a.user_question_id
  left join public.questions base_q on base_q.id=a.question_id
  join public.book_projects p on p.id=e.book_project_id
  join public.persons subject on subject.id=e.person_id
  join public.families family on family.id=subject.family_id
  where e.person_id=input_person_id and a.subject_person_id=input_person_id
    and ((q.book_project_id=e.book_project_id
      and (q.status='answered' or q.answered_at is not null))
      or exists(select 1 from public.book_work_manifests w
        where w.book_project_id=e.book_project_id and w.confirmed_at is not null
          and a.id=any(w.answer_ids)))
    and public.family_place_access_allowed()
    and public.experience_data_allowed(e.book_project_id,false)
    and (family_private.book_nenrin_scope_allows(p.id) is null
        or public.family_ring_answer_readable(a.id))
    and (family_private.book_nenrin_shared_answer(a.id,p.id)
      or family_private.family_ring_book_editor_delegate(a.id,a.book_project_id) or (
      (family.owner_user_id=auth.uid()
      or public.family_ring_is_self(e.person_id)
      or public.person_story_co_manager_allowed(e.person_id))
    and (e.visibility='family' or public.family_ring_is_self(e.person_id))));
$$;

commit;
