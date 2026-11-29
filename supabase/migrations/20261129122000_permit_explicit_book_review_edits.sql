begin;

-- Keep the existing private-row guard and allow only text and lock changes on
-- the exact answer that the subject delegated. Other fields and other answers
-- continue to use the existing owner and RLS protections.
create or replace function public.family_ring_guard_private_answer_update()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if auth.uid() is not null and old.subject_person_id is not null
    and (old.access_override='private_forever' or old.answer_personal_only or exists (
      select 1 from public.family_ring_story_editions e
      where e.answer_id=old.id and e.visibility='private'))
    and not public.family_ring_is_self(old.subject_person_id) then
    if public.book_private_review_allowed(old.id)
      and new.access_override in ('private_forever','inherit')
      and (to_jsonb(new) - array['transcript_edited','access_override','updated_at','text_revision'])
        is not distinct from
        (to_jsonb(old) - array['transcript_edited','access_override','updated_at','text_revision']) then
      return new;
    end if;
    raise exception 'This story belongs only to its subject' using errcode='42501';
  end if;
  return new;
end;
$$;

-- New links go through the identity-bound invitation flow.
create or replace function public.issue_project_role_invite(input_book_project_id uuid,input_role text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  raise exception '家族の招待から、本人確認付きのリンクを発行してください' using errcode='42501';
end;
$$;

CREATE OR REPLACE FUNCTION public.preview_project_role_invite(input_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare target_invite public.project_invites%rowtype;
declare target_title text;
begin
  if length(coalesce(input_token,'')) <> 64 then return jsonb_build_object('valid',false); end if;
  select * into target_invite from public.project_invites
    where claim_token=input_token;
  if target_invite.id is null or target_invite.invitee_email is null then return jsonb_build_object('valid',false); end if;
  select title into target_title from public.book_projects
    where id=target_invite.book_project_id and status='active';
  return jsonb_build_object('valid',target_title is not null
      and target_invite.status='pending' and target_invite.expires_at>now(),
    'title',target_title,'role',target_invite.role,
    'expires_at',target_invite.expires_at);
end;
$function$
;

commit;

