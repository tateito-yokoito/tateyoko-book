begin;

-- The three paid BOOK opening prompts were originally configured as profile material.
-- Include their stories by default before a selection has been saved. Existing
-- manifests, private answers, and trial prompts keep their current behavior.

CREATE OR REPLACE FUNCTION public.get_book_work(input_project_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare w public.book_work_manifests%rowtype; ids uuid[]; safe_ids uuid[]; result jsonb;
begin
  if public.can_manage_book_cover(input_project_id) is distinct from true
    or public.experience_data_allowed(input_project_id,false) is distinct from true then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  select * into w from public.book_work_manifests where book_project_id=input_project_id;
  if w.id is null then
    select coalesce(array_agg(a.id order by a.sequence_order,a.created_at),'{}') into ids
    from public.answers a left join public.user_questions q on q.id=a.user_question_id
    join public.book_projects p on p.id=a.book_project_id
    where a.book_project_id=input_project_id and a.subject_person_id=p.subject_person_id
      and public.book_answer_can_be_included(a.id)
      and coalesce(q.meta_json->>'onboarding_group','')<>'trial_experience'
      and (coalesce(q.meta_json->>'include_in_book_body','true')<>'false'
         or (q.question_id in ('TY_ONB01','TY_ONB02','TY_ONB03')
             and q.meta_json->>'onboarding_group'='starting_conversation'));
    return jsonb_build_object('answer_ids',ids,'revision',0,'confirmed_at',null);
  end if;
  if w.confirmed_at is null or public.book_role_is_helper(input_project_id) then
    select coalesce(array_agg(a.id order by array_position(w.answer_ids,a.id)),'{}')
      into safe_ids from public.answers a
      where a.id=any(w.answer_ids) and a.book_project_id=input_project_id
        and public.book_answer_can_be_included(a.id);
    result:=to_jsonb(w)-'snapshot'||jsonb_build_object(
      'answer_ids',safe_ids,'publication',null);
    if w.snapshot is not null then
      result:=result||jsonb_build_object('snapshot',jsonb_build_object(
        'project',w.snapshot->'project','cover',(w.snapshot->'cover')-'shipping_address',
        'subject',w.snapshot->'subject',
        'answers',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'answers','[]'::jsonb)) item
          where item->>'id'=any(select x::text from unnest(safe_ids) x)),
        'questions',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'questions','[]'::jsonb)) item
          where item->>'id' in (select a.user_question_id::text from public.answers a
            where a.id=any(safe_ids))),
        'media',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'media','[]'::jsonb)) item
          where item->>'answer_id'=any(select x::text from unnest(safe_ids) x)),
        'videos',(select coalesce(jsonb_agg(item),'[]'::jsonb)
          from jsonb_array_elements(coalesce(w.snapshot->'videos','[]'::jsonb)) item
          where (item->>'source_answer_id' is null and item->>'prompt_kind' in ('current_self','memory','message','free','custom'))
            or item->>'source_answer_id'=any(select x::text from unnest(safe_ids) x))));
    end if;
    return result;
  end if;
  return to_jsonb(w)||jsonb_build_object('publication',(
    select to_jsonb(p)||jsonb_build_object('items',(
      select jsonb_agg(to_jsonb(i) order by i.item_order)
      from public.voice_publication_items i where i.publication_id=p.id))
    from public.voice_publications p where p.work_manifest_id=w.id));
end;
$function$;

create or replace function public.book_visible_content_states(p uuid)
returns table(answer_id uuid, locked boolean, included boolean)
language sql stable security definer set search_path=pg_catalog,public as $$
 select a.id, not public.book_answer_can_be_included(a.id),
   public.book_answer_can_be_included(a.id) and case when w.id is not null then a.id=any(w.answer_ids)
     else coalesce(q.meta_json->>'onboarding_group','')<>'trial_experience'
       and (coalesce(q.meta_json->>'include_in_book_body','true')<>'false'
         or (q.question_id in ('TY_ONB01','TY_ONB02','TY_ONB03')
             and q.meta_json->>'onboarding_group'='starting_conversation')) end
 from public.answers a join public.book_projects b on b.id=a.book_project_id and b.subject_person_id=a.subject_person_id
 left join public.user_questions q on q.id=a.user_question_id
 left join public.book_work_manifests w on w.book_project_id=b.id
 where b.id=p and auth.uid() is not null and public.experience_data_allowed(p,false)
   and public.person_story_linked_answer_readable(a.id) and public.family_ring_answer_readable(a.id)
   and (public.family_answer_visible(a.id) or b.owner_user_id=auth.uid() or family_private.manages_book_answers(p,auth.uid()));
$$;

commit;
