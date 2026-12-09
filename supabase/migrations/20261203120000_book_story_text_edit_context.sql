begin;

create function public.book_story_text_edit_context(p uuid, target uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  answer public.answers%rowtype;
begin
  if auth.uid() is null or not coalesce(public.family_creator(p)
    or family_private.manages_book_answers(p,auth.uid()),false)
    or not coalesce(public.experience_data_allowed(p,true),false)
  then
    raise exception 'Subject access required' using errcode='42501';
  end if;

  select * into answer from public.answers where id=target and book_project_id=p;
  if answer.id is null or not public.person_story_linked_answer_readable(answer.id)
    or not public.family_ring_answer_readable(answer.id)
  then
    raise exception 'Story unavailable' using errcode='42501';
  end if;

  return jsonb_build_object(
    'id',answer.id,
    'selected_style',answer.selected_style,
    'transcript_edited',answer.transcript_edited,
    'transcript_readable',coalesce(nullif(answer.transcript_readable,''),nullif(answer.transcript_clean,''),answer.transcript_raw),
    'text_revision',answer.text_revision
  );
end;
$$;

revoke all on function public.book_story_text_edit_context(uuid,uuid) from public,anon;
grant execute on function public.book_story_text_edit_context(uuid,uuid) to authenticated;

commit;
