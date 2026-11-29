-- An invited collaborator cannot use the legacy proxy-consent operation to
-- grant themselves a different role or change the subject's production mode.
CREATE OR REPLACE FUNCTION public.family_confirm_production_support(p uuid, supporter uuid, confirmed boolean, mode text DEFAULT 'supporter'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare b book_projects%rowtype; s project_supporters%rowtype; c family_production_consents%rowtype;
begin
 if auth.uid() is null or confirmed is distinct from true or mode not in('self','supporter') or mode is null then raise exception 'Explicit production consent required' using errcode='42501';end if;
 select * into b from book_projects where id=p and status='active' for update;
 if b.id is null or not family_managed(p) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into s from project_supporters where book_project_id=p and supporter_user_id=supporter and status='active' and can_operate_recording for update;
 if s.id is null or not (family_subject(p) or (auth.uid()=supporter and family_supporter(p)
   and s.meta_json->>'source' is distinct from 'household_role_link')) then raise exception 'Forbidden' using errcode='42501';end if;
 -- An attestation is not a way to undo the subject's withdrawal of access.
 if not family_subject(p) and exists(select 1 from family_production_consents where project_id=p and supporter_user_id=supporter and revoked_at is not null and revoked_by<>supporter)
 then raise exception 'Subject approval required after revocation' using errcode='42501';end if;
 if mode='self' and not exists(select 1 from family_subject_bindings where person_id=b.subject_person_id and subject_user_id is not null) then raise exception 'Subject account required for self mode';end if;
 select * into c from family_production_consents where project_id=p and supporter_user_id=supporter and revoked_at is null;
 if not found then
  insert into family_production_consents(project_id,person_id,supporter_id,supporter_user_id,confirmed_by,subject_intent_confirmed)
  values(p,b.subject_person_id,s.id,supporter,auth.uid(),true) returning * into c;
  insert into family_production_events(project_id,person_id,actor_id,supporter_id,consent_id,event)
  values(p,b.subject_person_id,auth.uid(),s.id,c.id,'consent');
 end if;
 if (select production_mode from family_subject_bindings where person_id=b.subject_person_id) is distinct from mode then
  update family_subject_bindings set production_mode=mode where person_id=b.subject_person_id;
  insert into family_production_events(project_id,person_id,actor_id,supporter_id,consent_id,event,detail)
  values(p,b.subject_person_id,auth.uid(),s.id,c.id,'mode',jsonb_build_object('mode',mode));
 end if;
 return c.id;
end $function$
;

