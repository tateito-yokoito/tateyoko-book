begin;
set local lock_timeout='3s';

-- Membership is evaluated against this particular BOOK on every use.
create function family_private.manages_book_answers(project uuid, actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select family_private.is_book_production_manager(project,actor) or public.is_project_co_manager(project,actor);
$$;
revoke all on function family_private.manages_book_answers(uuid,uuid) from public,anon,authenticated;

create or replace function public.book_private_review_allowed(input_answer uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists (
    select 1 from public.answers a where a.id=input_answer
      and family_private.manages_book_answers(a.book_project_id,auth.uid())
      and public.experience_data_allowed(a.book_project_id,false)
      and (a.access_override='private_forever' or a.answer_personal_only or exists (
        select 1 from public.family_ring_story_editions e where e.answer_id=a.id and e.visibility='private'))
      and public.person_story_linked_answer_readable(a.id)
  );
$$;
create or replace function public.family_ring_answer_readable(input_answer_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select not exists (
   select 1 from public.answers a left join public.book_projects p on p.id=a.book_project_id
     left join public.family_ring_story_editions e on e.answer_id=a.id
   where a.id=input_answer_id and (a.access_override='private_forever' or a.answer_personal_only or e.visibility='private')
     and not coalesce(public.family_ring_is_self(coalesce(a.subject_person_id,p.subject_person_id)),false)
     and not (a.book_project_id is null and a.subject_person_id is null and a.user_id=auth.uid())
     and not public.book_private_review_allowed(a.id));
$$;
create or replace function public.family_ring_guard_private_answer_update()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare editable constant text[]:=array['transcript_raw','transcript_clean','transcript_readable',
  'transcript_essay','transcript_edited','selected_style','access_override','updated_at','text_revision','meta_json'];
begin
  if auth.uid() is not null
    and (old.access_override='private_forever' or old.answer_personal_only or exists (
      select 1 from public.family_ring_story_editions e
      where e.answer_id=old.id and e.visibility='private'))
    and not coalesce(public.family_ring_is_self(coalesce(old.subject_person_id,
      (select p.subject_person_id from public.book_projects p where p.id=old.book_project_id))),false)
    and not (old.book_project_id is null and old.subject_person_id is null and old.user_id=auth.uid()) then
    if family_private.manages_book_answers(old.book_project_id,auth.uid())
      and public.experience_data_allowed(old.book_project_id,true)
      and public.person_story_linked_answer_readable(old.id)
      and (new.meta_json is not distinct from old.meta_json or new.meta_json =
        coalesce(old.meta_json,'{}'::jsonb)||jsonb_build_object('last_actor_user_id',auth.uid()))
      and (to_jsonb(old) - editable) is not distinct from (to_jsonb(new) - editable) then
      return new;
    end if;
    raise exception 'This story belongs only to its subject' using errcode='42501';
  end if;
  return new;
end;
$$;



CREATE OR REPLACE FUNCTION public.family_edit_story(p uuid, answer_id uuid, style text, body text, expected jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a answers%rowtype;
begin
 if not (family_creator(p) or family_private.manages_book_answers(p,auth.uid())) or not experience_data_allowed(p,true) then raise exception 'Subject access required' using errcode='42501'; end if;
 select * into a from answers where id=answer_id and book_project_id=p for update;
 if a.id is null or not public.person_story_linked_answer_readable(a.id) or not public.family_ring_answer_readable(a.id) then raise exception 'Story unavailable'; end if;
 if style is null or style not in ('clean','readable','essay') or body is null or octet_length(body)>400000 then raise exception 'Invalid draft'; end if;
 -- Lost response retry is safe; a concurrent edit must not be overwritten.
 if a.selected_style=style and a.transcript_edited=body then return; end if;
 if expected is null or jsonb_build_object('style',a.selected_style,'body',a.transcript_edited) is distinct from expected
 then raise exception 'Story changed; reload before editing' using errcode='40001'; end if;
 update answers set selected_style=style,transcript_edited=body,
 meta_json=coalesce(meta_json,'{}')||jsonb_build_object('last_actor_user_id',auth.uid()) where id=a.id;
end $function$;

-- The former per-answer grant is superseded by active BOOK roles.
-- Preserve historical consents while retiring the client mutation.
revoke execute on function public.set_book_private_review(uuid,uuid,uuid,boolean),
 public.book_private_review_options(uuid) from public,anon,authenticated;
commit;
