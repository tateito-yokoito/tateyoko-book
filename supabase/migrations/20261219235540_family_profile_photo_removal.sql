begin;

-- A proposal with neither upload path requests that the active portrait be cleared.
alter table family_private.profile_portrait_proposals
  alter column crop_path drop not null,
  alter column source_path drop not null,
  add constraint profile_portrait_proposals_paths_check check (
    (crop_path is not null and source_path is not null)
    or (crop_path is null and source_path is null and base_crop is not null)
  );

alter table family_private.profile_portrait_history
  drop constraint profile_portrait_history_action_check,
  add constraint profile_portrait_history_action_check
    check (action in ('changed','approved','delegated','protected','removed','approved_removal'));

create or replace function family_private.record_profile_portrait_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); mode text; proposed text;
begin
  if actor is null or (new.portrait_storage_path,new.portrait_source_storage_path)
    is not distinct from (old.portrait_storage_path,old.portrait_source_storage_path) then return new; end if;
  mode:=family_private.profile_portrait_mode(old,actor);
  if mode not in ('self','family') then raise insufficient_privilege; end if;
  if mode='self' then
    select proposer_name into proposed from family_private.profile_portrait_proposals
      where person_id=old.id and crop_path=new.portrait_storage_path;
    insert into family_private.profile_portrait_control values(old.id,new.portrait_storage_path is not null)
      on conflict (person_id) do update set protected=excluded.protected;
  end if;
  insert into family_private.profile_portrait_history(person_id,actor_name,action,proposed_by)
  values(old.id,family_private.profile_portrait_actor_name(old.family_id,actor),
    case
      when new.portrait_storage_path is null then 'removed'
      when proposed is null then 'changed'
      else 'approved'
    end,proposed);
  delete from family_private.profile_portrait_proposals where person_id=old.id;
  return new;
end;
$$;
create or replace function public.change_family_profile_portrait(input_person uuid,input_action text,
  input_crop text default null,input_source text default null,input_proposal uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare p public.persons; mode text; actor uuid:=auth.uid(); path text; x family_private.profile_portrait_proposals;
begin
  if actor is null or not public.family_place_access_allowed() or not public.family_tree_person_visible(input_person)
    then raise insufficient_privilege; end if;
  select * into strict p from public.persons where id=input_person for update;
  mode:=family_private.profile_portrait_mode(p,actor);
  if input_action in ('save','propose') then
    if (input_action='propose' and mode<>'propose') or (input_action='save' and mode not in ('family','self')) then
      raise exception '写真の変更方法が変わりました。ページを開き直してください。' using errcode='PT409';
    end if;
    foreach path in array array[input_crop,input_source] loop
      if path is null or split_part(path,'/',1)<>actor::text or split_part(path,'/',2)<>p.id::text
        then raise insufficient_privilege; end if;
      perform family_private.lock_family_media_reference('family-person-portraits',path);
      if not exists(select from storage.objects o where o.bucket_id='family-person-portraits' and o.name=path)
        then raise exception '写真が見つかりません。もう一度選んでください。' using errcode='PT409'; end if;
    end loop;
    if input_action='save' then
      update public.persons set portrait_storage_path=input_crop,portrait_source_storage_path=input_source where id=p.id;
    else
      insert into family_private.profile_portrait_proposals(person_id,proposer,proposer_name,crop_path,source_path,base_crop)
      values(p.id,actor,family_private.profile_portrait_actor_name(p.family_id,actor),input_crop,input_source,p.portrait_storage_path)
      on conflict (person_id,proposer) do update set crop_path=excluded.crop_path,source_path=excluded.source_path,
        base_crop=excluded.base_crop,proposer_name=excluded.proposer_name,created_at=now();
    end if;
  elsif input_action in ('remove','propose_remove') then
    if (input_action='remove' and mode not in ('self','family'))
      or (input_action='propose_remove' and mode<>'propose')
      or not family_private.basic_profile_row_readable(p.id) then raise insufficient_privilege; end if;
    -- input_crop is the photo the user confirmed removing.
    if p.portrait_storage_path is null or input_crop is distinct from p.portrait_storage_path then
      raise exception 'プロフィール写真が変更されました。画面を開き直してご確認ください。' using errcode='PT409';
    end if;
    if input_action='remove' then
      update public.persons set portrait_storage_path=null,portrait_source_storage_path=null where id=p.id;
    else
      insert into family_private.profile_portrait_proposals(person_id,proposer,proposer_name,base_crop)
      values(p.id,actor,family_private.profile_portrait_actor_name(p.family_id,actor),p.portrait_storage_path)
      on conflict (person_id,proposer) do update set crop_path=null,source_path=null,
        base_crop=excluded.base_crop,proposer_name=excluded.proposer_name,created_at=now();
    end if;
  elsif input_action in ('approve','reject','withdraw') then
    select * into x from family_private.profile_portrait_proposals where id=input_proposal and person_id=p.id;
    if x.id is null or (input_action='withdraw' and x.proposer<>actor)
      or (input_action<>'withdraw' and mode<>'self') then raise insufficient_privilege; end if;
    if input_action='approve' then
      if x.base_crop is distinct from p.portrait_storage_path
        or family_private.profile_portrait_mode(p,x.proposer)='none' then
        raise exception 'この提案はもう承認できません。' using errcode='PT409';
      end if;
      if x.crop_path is null and (not family_private.basic_profile_row_readable(p.id)
        or p.portrait_storage_path is null) then raise insufficient_privilege; end if;
      update public.persons set portrait_storage_path=x.crop_path,portrait_source_storage_path=x.source_path where id=p.id;
      if x.crop_path is null then
        -- The update trigger wrote the removal history under the locked person row.
        update family_private.profile_portrait_history
          set action='approved_removal',proposed_by=x.proposer_name
          where id=(select max(h.id) from family_private.profile_portrait_history h where h.person_id=p.id);
      end if;
    else
      delete from family_private.profile_portrait_proposals where id=x.id;
    end if;
  elsif input_action in ('delegate','protect') then
    if mode<>'self' or p.portrait_storage_path is null then raise insufficient_privilege; end if;
    if family_private.profile_portrait_protected(p) is distinct from (input_action='protect') then
      insert into family_private.profile_portrait_control values(p.id,input_action='protect')
        on conflict(person_id) do update set protected=excluded.protected;
      insert into family_private.profile_portrait_history(person_id,actor_name,action)
        values(p.id,family_private.profile_portrait_actor_name(p.family_id,actor),
          case input_action when 'delegate' then 'delegated' else 'protected' end);
    end if;
  else raise invalid_parameter_value;
  end if;
end;
$$;

commit;
