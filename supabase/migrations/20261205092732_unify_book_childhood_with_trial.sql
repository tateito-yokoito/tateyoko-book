begin;

-- The trial catalogue and order are independent of the paid BOOK edition.
create temporary table book_childhood_prompt_update (
  book_id text primary key, trial_id text unique, wording text, hint text
) on commit drop;
insert into book_childhood_prompt_update values
 ('TY_Q01','TY_TRIAL_CHILDHOOD01','幼い頃、どんなところに住んでいましたか？','住んでいた家のことや、家の周りの景色・雰囲気など、思い出せることから聞かせてください。'),
 ('TY_Q02','TY_TRIAL_CHILDHOOD03','その頃、どんな遊びが好きでしたか？','どこで、どんなふうに遊んでいましたか。よく遊んだ場所のことも聞かせてください。'),
 ('TY_BOOK_CHILDHOOD_PEOPLE','TY_TRIAL_CHILDHOOD02','その頃、よく一緒にいたのはどんな人ですか？','まずは一人から。二人目、三人目も思い出したら、どんな人だったか聞かせてください。');

insert into public.questions (id,sequence_order,chapter,chapter_id,content,is_active,meta_json)
select p.book_id,(select max(sequence_order)+1 from public.questions),q.chapter,q.chapter_id,p.wording,true,
  q.meta_json || jsonb_build_object('prompt_hint',p.hint,'angle','一緒にいた人')
from public.questions q cross join book_childhood_prompt_update p
where q.id='TY_Q03' and p.book_id='TY_BOOK_CHILDHOOD_PEOPLE'
on conflict (id) do nothing;

update public.questions q set content=p.wording,meta_json=coalesce(q.meta_json,'{}') || jsonb_build_object('prompt_hint',p.hint)
from book_childhood_prompt_update p where p.book_id=q.id;

update public.question_set_items item set question_id=p.book_id,question_text_snapshot=p.wording,
  prompt_hint_snapshot=p.hint,
  reassurance_text_snapshot=case when p.book_id='TY_BOOK_CHILDHOOD_PEOPLE' then null else item.reassurance_text_snapshot end
from book_childhood_prompt_update p,public.question_sets s
where s.id=item.question_set_id and s.code='tateito_yokoito_standard_v2'
  and (item.question_id=p.book_id or (item.question_id='TY_Q03' and p.book_id='TY_BOOK_CHILDHOOD_PEOPLE'));

-- Existing editions retain answer IDs, text, media, privacy, and saved selections.
-- A previously answered or customized house prompt remains accessible as an extra.
do $migration$
declare old_q public.user_questions%rowtype; people record; new_sequence integer;
begin
  select * into strict people from book_childhood_prompt_update where book_id='TY_BOOK_CHILDHOOD_PEOPLE';
  for old_q in
    select q.* from public.user_questions q
    join public.book_projects b on b.id=q.book_project_id
    where q.question_id='TY_Q03' and q.is_active
      and b.project_type='koebook' and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy','trial')
      and not exists(select 1 from public.book_work_manifests w where w.book_project_id=b.id and w.confirmed_at is not null)
      and not exists(select 1 from public.user_questions u where u.book_project_id=b.id and u.question_id=people.book_id)
    for update of b,q
  loop
    if exists(select 1 from public.answers a where a.user_question_id=old_q.id)
       and (not public.experience_data_allowed(old_q.book_project_id,true)
         or exists(select 1 from public.experience_contracts c where c.book_project_id=old_q.book_project_id
           and c.payment_confirmed_at is not null and c.refund_confirmed_at is null and c.main_experience_started_at is null))
    then continue; end if;
    if old_q.custom_question_text is not null or old_q.status='answered'
       or exists(select 1 from public.answers a where a.user_question_id=old_q.id)
       or exists(select 1 from public.person_story_book_links l where l.user_question_id=old_q.id) then
      select greatest(
        coalesce((select max(q.sequence_order) from public.user_questions q where q.book_project_id=old_q.book_project_id),0),
        coalesce((select max(a.sequence_order) from public.answers a where a.book_project_id=old_q.book_project_id),0)
      )+1 into new_sequence;
      update public.user_questions set sequence_order=new_sequence,
        meta_json=coalesce(meta_json,'{}') || '{"question_role":"custom_story"}'::jsonb where id=old_q.id;
      update public.answers set sequence_order=new_sequence
        where user_question_id=old_q.id and book_project_id=old_q.book_project_id;
      insert into public.user_questions (user_id,book_project_id,participant_id,question_id,sequence_order,
        chapter,chapter_title_snapshot,chapter_subtitle_snapshot,question_text_snapshot,status,is_active,meta_json)
      values (old_q.user_id,old_q.book_project_id,old_q.participant_id,people.book_id,old_q.sequence_order,
        old_q.chapter,old_q.chapter_title_snapshot,old_q.chapter_subtitle_snapshot,people.wording,'pending',true,
        (coalesce(old_q.meta_json,'{}') - 'book_wording_adjusted' - 'reassurance_text')
          || jsonb_build_object('prompt_hint',people.hint,'angle','一緒にいた人'));
    else
      update public.user_questions set question_id=people.book_id,question_text_snapshot=people.wording,
        status='pending',answered_at=null,
        meta_json=(coalesce(meta_json,'{}') - 'reassurance_text') || jsonb_build_object('prompt_hint',people.hint,'angle','一緒にいた人')
        where id=old_q.id;
    end if;
  end loop;
end
$migration$;

update public.user_questions q set question_text_snapshot=p.wording,
  meta_json=coalesce(q.meta_json,'{}') || jsonb_build_object('prompt_hint',p.hint)
from book_childhood_prompt_update p,public.book_projects b
where q.question_id=p.book_id and p.book_id in ('TY_Q01','TY_Q02')
  and b.id=q.book_project_id and b.project_type='koebook' and b.status='active'
  and b.access_status in ('paid','zero_paid','gifted','legacy','trial')
  and not exists(select 1 from public.book_work_manifests w where w.book_project_id=b.id and w.confirmed_at is not null);

update public.person_story_question_map m set book_question_id=p.book_id,updated_at=now()
from book_childhood_prompt_update p
where m.story_question_key=p.trial_id and m.book_question_id is distinct from p.book_id;

-- Fold previously claimed trial answers into an empty main slot. Keep a
-- second answer as an extra when someone has already answered both versions.
create function family_private.move_carried_childhood_answers(input_project_id uuid)
returns void language plpgsql
set search_path=pg_catalog,public,pg_temp as $move$
declare source record; target public.user_questions%rowtype;
begin
  for source in
    select q.*,m.book_question_id as book_id
    from public.user_questions q
    join public.person_story_question_map m on m.story_question_key=q.question_id and m.enabled
    join public.book_projects b on b.id=q.book_project_id
    where b.id=input_project_id and q.is_active
      and q.question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')
      and q.meta_json->>'onboarding_group'='trial_experience'
      and b.project_type='koebook' and b.status='active' and b.access_status in ('paid','zero_paid','gifted','legacy')
      and public.experience_data_allowed(b.id,true)
      and not exists(select 1 from public.experience_contracts c where c.book_project_id=b.id
        and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
        and (c.main_experience_started_at is null or to_jsonb(c)->>'trial_carry_decision'='do_not_carry'))
      and not exists(select 1 from public.book_work_manifests w where w.book_project_id=b.id and w.confirmed_at is not null)
    for update of b,q
  loop
    if not exists(select 1 from public.answers a where a.user_question_id=source.id and a.book_project_id=source.book_project_id) then
      -- Keep trial placeholders for trial access; paid question lists omit them.
      continue;
    end if;
    select * into target from public.user_questions q where q.book_project_id=source.book_project_id
      and q.question_id=source.book_id and q.is_active for update;
    if target.id is not null
      and not exists(select 1 from public.answers a where a.book_project_id=source.book_project_id
        and (a.user_question_id=target.id or a.sequence_order=target.sequence_order))
      and not exists(select 1 from public.person_story_book_links l where l.user_question_id=target.id)
    then
      update public.answers set user_question_id=target.id,question_id=target.question_id,sequence_order=target.sequence_order,
        meta_json=coalesce(meta_json,'{}') || jsonb_build_object('user_question_id',target.id)
        where user_question_id=source.id and book_project_id=source.book_project_id;
      update public.person_story_book_links set user_question_id=target.id
        where user_question_id=source.id and book_project_id=source.book_project_id;
      update public.user_questions set status='answered',answered_at=coalesce(source.answered_at,now()) where id=target.id;
      update public.user_questions set is_active=false where id=source.id;
    else
      update public.user_questions set chapter='幼い頃',chapter_title_snapshot='幼い頃',
        meta_json=(coalesce(meta_json,'{}') - 'onboarding_group' - 'flow_phase') ||
          '{"flow_type":"story","question_role":"custom_story","theme_code":"ty_theme_childhood","theme_order":1,"include_in_book_body":true,"include_in_story_list":true}'::jsonb
        where id=source.id;
    end if;
  end loop;
end
$move$;
revoke all on function family_private.move_carried_childhood_answers(uuid) from public,anon,authenticated;

-- No choice was presented in the legacy checkout. Previously claimed answers
-- can move there, and projects that have already accepted are handled as well.
do $migration$
declare project record;
begin
  for project in
    select distinct q.book_project_id from public.user_questions q
    join public.answers a on a.user_question_id=q.id and a.book_project_id=q.book_project_id
    where q.question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')
      and not exists(
        select 1 from public.experience_contracts c where c.book_project_id=q.book_project_id
          and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
          and (to_jsonb(c)->>'trial_carry_decision'='do_not_carry' or (
            to_regprocedure('public.start_main_experience_with_trial_choice(uuid,boolean,text)') is not null
            and c.main_experience_started_at is null and to_jsonb(c)->>'trial_carry_decision' is null)))
  loop
    perform family_private.move_carried_childhood_answers(project.book_project_id);
  end loop;
end
$migration$;

CREATE OR REPLACE FUNCTION public.claim_guest_trial_copy_internal(input_token_hash text, input_user_id uuid, input_project_id uuid, input_audio_paths jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'storage', 'pg_temp'
AS $function$
declare trial public.guest_trial_sessions%rowtype;
declare project public.book_projects%rowtype;
declare item public.guest_trial_answers%rowtype;
declare target public.user_questions%rowtype;
declare guest_question public.user_questions%rowtype;
declare answer_id uuid;
declare audio_path text;
declare photo record;
declare photo_path text;
declare linked_story_id uuid;
declare keep_in_trial boolean;

declare n integer := 0;
declare next_seq integer;
declare copied integer := 0;
begin
 if input_token_hash !~ '^[a-f0-9]{64}$' or input_user_id is null
   or input_project_id is null or jsonb_typeof(input_audio_paths) is distinct from 'object'
 then raise exception 'Invalid claim' using errcode='22023'; end if;
 select * into trial from public.guest_trial_sessions
   where token_hash=input_token_hash for update;
 if trial.id is null or trial.origin_kind <> 'self'
 then raise exception 'Trial not found' using errcode='42501'; end if;
 if trial.status='claimed' then
   if trial.claimed_user_id is distinct from input_user_id
     or trial.claimed_project_id is distinct from input_project_id
   then raise exception 'Trial belongs to another account' using errcode='42501'; end if;
   return jsonb_build_object('status','claimed','project_id',input_project_id,'count',3);
 end if;
 if trial.status <> 'completed' or trial.expires_at <= now()
 then raise exception 'Trial is not complete or has expired' using errcode='55000'; end if;
 select * into project from public.book_projects where id=input_project_id for update;
 if project.id is null or project.owner_user_id is distinct from input_user_id
   or project.status <> 'active' or project.project_type <> 'koebook'
   or project.subject_person_id is null
   or not exists(select 1 from public.user_person_links l where l.user_id=input_user_id
     and l.person_id=project.subject_person_id and l.role='self')
 then raise exception 'Not an owned story' using errcode='42501'; end if;
 select exists(select 1 from public.experience_contracts c where c.book_project_id=project.id
   and c.payment_confirmed_at is not null and c.refund_confirmed_at is null
   and (c.main_experience_started_at is null or to_jsonb(c)->>'trial_carry_decision'='do_not_carry'))
   into keep_in_trial;
 if (select count(*) from public.guest_trial_answers a where a.session_id=trial.id
   and a.transcription_state='complete' and (length(btrim(a.transcript))>0 or a.photo_only)
   and a.question_id in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')) <> 3
 then raise exception 'Three completed answers required' using errcode='22023'; end if;

 select greatest(
   coalesce((select max(q.sequence_order) from public.user_questions q
     where q.book_project_id=project.id),0),
   coalesce((select max(a.sequence_order) from public.answers a
     where a.user_id=input_user_id),0)
 )+1 into next_seq;
 for item in select * from public.guest_trial_answers where session_id=trial.id
   order by question_id loop
   n := n+1;
   select * into target from public.user_questions q
     where not keep_in_trial and q.book_project_id=project.id and q.user_id=input_user_id and q.is_active
       and q.question_id=case item.question_id
         when 'TY_TRIAL_CHILDHOOD01' then 'TY_Q01'
         when 'TY_TRIAL_CHILDHOOD02' then 'TY_BOOK_CHILDHOOD_PEOPLE'
         when 'TY_TRIAL_CHILDHOOD03' then 'TY_Q02' end
       and not exists(select 1 from public.answers a where a.book_project_id=project.id
         and (a.user_question_id=q.id or a.sequence_order=q.sequence_order));
   if target.id is null then
     select * into guest_question from public.user_questions q
       where q.book_project_id=project.id and q.user_id=input_user_id
         and q.question_id=item.question_id;
     if guest_question.id is null then
       insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,
         chapter,chapter_title_snapshot,question_text_snapshot,status,is_active,meta_json)
       select input_user_id,project.id,q.id,next_seq,'幼い頃','幼い頃',q.content,
         'pending',true,q.meta_json
       from public.questions q where q.id=item.question_id
       returning * into guest_question;
       if guest_question.id is null then raise exception 'Question missing'; end if;
       next_seq := next_seq+1;
     end if;
     -- Keep both stories if the main BOOK question was already answered.
     update public.user_questions set chapter='幼い頃',chapter_title_snapshot='幼い頃',is_active=true,
       meta_json=case when keep_in_trial then meta_json
         else (coalesce(meta_json,'{}') - 'onboarding_group' - 'flow_phase') ||
         '{"flow_type":"story","question_role":"custom_story","theme_code":"ty_theme_childhood","theme_order":1,"include_in_story_list":true,"include_in_book_body":true}'::jsonb end
       where id=guest_question.id;
     target := guest_question;
   end if;
   if exists(select 1 from public.answers a where a.user_id=input_user_id
     and a.book_project_id=project.id and a.sequence_order=target.sequence_order)
   then raise exception 'An answer already occupies the target question' using errcode='23505'; end if;

   audio_path:=nullif(input_audio_paths->>item.question_id,'');
   if item.audio_path is not null then
     if audio_path is null or audio_path !~ ('^' || input_user_id::text || '/' ||
       project.id::text || '/guest-trial/' || item.question_id || '\.(m4a|aac|webm|ogg|mp3)$')
       or not exists(select 1 from storage.objects o where o.bucket_id='audio' and o.name=audio_path)
     then raise exception 'Copied audio is missing' using errcode='22023'; end if;
   elsif audio_path is not null then
     raise exception 'Unexpected audio' using errcode='22023';
   end if;

   insert into public.answers(user_id,book_project_id,speaker_person_id,subject_person_id,
     user_question_id,question_id,sequence_order,transcript_raw,transcript_clean,
     transcript_readable,transcript_edited,selected_style,meta_json,created_at,access_override,answer_personal_only)
   values(input_user_id,project.id,project.subject_person_id,project.subject_person_id,
     target.id,target.question_id,target.sequence_order,item.transcript,item.transcript,
     item.transcript,item.transcript,'readable',jsonb_build_object(
       'story_origin','question','user_question_id',target.id,
       'guest_trial_question_id',item.question_id,'guest_trial_version','childhood_v1'),item.saved_at,
       case when item.private_requested then 'private_forever' else 'inherit' end,item.private_requested)
   returning id into answer_id;
   if audio_path is not null then
     insert into public.media_assets(answer_id,user_id,family_id,book_project_id,
       person_id,asset_type,storage_path,meta_json)
     values(answer_id,input_user_id,project.family_id,project.id,
       project.subject_person_id,'audio',audio_path,'{}'::jsonb);
     copied:=copied+1;
   end if;
   select story_id into linked_story_id from public.guest_trial_ring_links
     where session_id=trial.id and question_id=item.question_id;
   for photo in select id, storage_path from public.guest_trial_answer_photos
     where session_id=trial.id and question_id=item.question_id order by created_at, id loop
     photo_path := input_user_id::text ||
       case when linked_story_id is null then '/guest-trial-photo/'
         else '/' || linked_story_id::text || '/guest-trial-' end ||
       regexp_replace(photo.storage_path, '^.*/', '');
     if not exists (select 1 from storage.objects where bucket_id='photos' and name=photo_path)
     then raise exception 'Copied photo is missing' using errcode='22023'; end if;
     insert into public.media_assets(answer_id,user_id,family_id,book_project_id,person_id,asset_type,
       storage_path,meta_json)
     values(answer_id,input_user_id,project.family_id,project.id,project.subject_person_id,'photo',
       photo_path,'{}'::jsonb);
   end loop;
   update public.user_questions set status='answered',answered_at=item.saved_at
     where id=target.id;
 end loop;
 if n<>3 then raise exception 'Three answers required'; end if;
 update public.guest_trial_sessions set status='claimed',claimed_user_id=input_user_id,
   claimed_project_id=project.id,last_used_at=now() where id=trial.id;
 return jsonb_build_object('status','claimed','project_id',project.id,
   'count',n,'audio_count',copied);
end;
$function$;

create or replace function public.prepare_childhood_story_questions(input_project_id uuid)
returns void language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare
  project public.book_projects%rowtype;
  story record;
  next_seq integer;
begin
  select * into project from public.book_projects where id=input_project_id
    and owner_user_id=auth.uid() and status='active' and access_status in ('paid','zero_paid','gifted','legacy') for update;
  if project.id is null or not exists(select 1 from public.user_person_links where
    user_id=auth.uid() and person_id=project.subject_person_id and role='self')
    or exists(select 1 from public.book_work_manifests where book_project_id=project.id and confirmed_at is not null)
    then return; end if;
  for story in select s.id,s.question_key from public.family_free_stories s
    where s.person_id=project.subject_person_id and s.question_key in
      ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')
      and public.family_free_story_can_write(s.id)
      and (nullif(trim(s.body),'') is not null or exists(select 1 from public.family_free_story_media m where m.story_id=s.id))
      and not exists(select 1 from public.person_story_book_links l where l.story_id=s.id and l.book_project_id=project.id)
      and not exists(select 1 from public.user_questions q where q.book_project_id=project.id and q.question_id=s.question_key)
      and not exists(select 1 from public.person_story_question_map m
        join public.user_questions q on q.question_id=m.book_question_id
        where m.enabled and m.story_question_key=s.question_key and q.book_project_id=project.id and q.is_active)
    order by s.question_slot loop
    select greatest(coalesce((select max(sequence_order) from public.user_questions where user_id=auth.uid()),0),
      coalesce((select max(sequence_order) from public.answers where user_id=auth.uid()),0))+1 into next_seq;
    insert into public.user_questions(user_id,book_project_id,question_id,sequence_order,chapter,chapter_title_snapshot,question_text_snapshot,status,is_active,meta_json)
      select auth.uid(),project.id,q.id,next_seq,'幼い頃','幼い頃',q.content,'pending',true,q.meta_json from public.questions q where q.id=story.question_key;
  end loop;
end; $$;

CREATE OR REPLACE FUNCTION public.attach_person_story_to_book(input_project_id uuid, input_user_question_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'storage'
AS $function$
declare
  p public.book_projects%rowtype;
  q public.user_questions%rowtype;
  s public.family_free_stories%rowtype;
  existing_id uuid;
  new_answer_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  select * into p from public.book_projects
    where id=input_project_id and status='active' for update;
  if p.id is null or p.owner_user_id<>auth.uid()
    or p.subject_person_id is null
    or p.access_status not in ('paid','gifted','legacy')
    or exists(select 1 from public.book_work_manifests w
      where w.book_project_id=p.id and w.confirmed_at is not null) then
    return jsonb_build_object('status','unavailable');
  end if;
  select * into q from public.user_questions
    where id=input_user_question_id and book_project_id=p.id
      and user_id=p.owner_user_id and is_active=true;
  if q.id is null or (coalesce(q.meta_json->>'onboarding_group','')='trial_experience'
    and q.question_id not in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03'))
    or (coalesce(q.meta_json->>'include_in_book_body','true')='false' and q.question_id not in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')) then
    return jsonb_build_object('status','unavailable');
  end if;
  select l.answer_id into existing_id from public.person_story_book_links l
    where l.book_project_id=p.id and l.user_question_id=q.id;
  if existing_id is not null then
    return jsonb_build_object('status','linked','answer_id',existing_id);
  end if;
  select fs.* into s from public.family_free_stories fs
    join public.person_story_question_map m
      on m.story_question_key=fs.question_key and m.enabled
    where fs.person_id=p.subject_person_id
      and m.book_question_id=q.question_id
      and (s.question_key not in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03')
        or (not exists(select 1 from public.experience_contracts c where c.book_project_id=p.id
          and c.refund_confirmed_at is null and to_jsonb(c)->>'trial_carry_decision'='do_not_carry')
          and (exists(select 1 from public.experience_contracts c where c.book_project_id=p.id
          and c.refund_confirmed_at is null and to_jsonb(c)->>'trial_carry_decision'='carry')
        or exists(select 1 from public.guest_trial_ring_links g
          join public.guest_trial_sessions t on t.id=g.session_id
          where g.story_id=s.id and t.status='claimed' and t.claimed_project_id=p.id
            and t.claimed_user_id=p.owner_user_id))))
      and (nullif(btrim(fs.body),'') is not null or exists(
        select 1 from public.family_free_story_media fm where fm.story_id=fs.id))
    order by fs.created_at,fs.id limit 1 for update of fs;
  if s.id is null then return jsonb_build_object('status','no_story'); end if;
  if not public.family_free_story_can_read(s.id)
    or not public.family_free_story_can_write(s.id) then
    return jsonb_build_object('status','forbidden');
  end if;
  -- The paid claim owns the copy while checkout is finalizing this session.
  if exists(select 1 from public.guest_trial_ring_links l join public.guest_trial_sessions t on t.id=l.session_id
      where l.story_id=s.id and t.purchase_bound_project_id=p.id and t.status='completed') then
    return jsonb_build_object('status','purchase_pending');
  end if;
  if exists(select 1 from public.person_story_book_links l where l.book_project_id=p.id and l.story_id=s.id) then
    return jsonb_build_object('status','already_attached');
  end if;
  if exists(select 1 from public.family_free_story_media fm
      where fm.story_id=s.id and
        (fm.storage_bucket<>case when fm.asset_type='photo' then 'photos' else 'audio' end
         or not exists(select 1 from storage.objects o
           where o.bucket_id=fm.storage_bucket and o.name=fm.storage_path))) then
    return jsonb_build_object('status','media_pending');
  end if;
  if exists(select 1 from public.answers a where a.book_project_id=p.id
      and (a.user_question_id=q.id or
        (a.user_id=p.owner_user_id and a.sequence_order=q.sequence_order))) then
    return jsonb_build_object('status','conflict');
  end if;
  insert into public.answers(
    user_id,book_project_id,speaker_person_id,subject_person_id,
    user_question_id,question_id,sequence_order,
    transcript_clean,transcript_readable,transcript_edited,meta_json,access_override
  ) values (
    p.owner_user_id,p.id,p.subject_person_id,p.subject_person_id,
    q.id,q.question_id,q.sequence_order,
    s.body,s.body,s.body,
    case when s.question_key in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03') then jsonb_build_object('guest_trial_version','childhood_v1','guest_trial_question_id',s.question_key) else '{}'::jsonb end,
    case when s.visibility='private' then 'private_forever' else 'inherit' end
  ) returning id into new_answer_id;
  insert into public.person_story_book_links
    (book_project_id,user_question_id,story_id,answer_id)
  values (p.id,q.id,s.id,new_answer_id);
  insert into public.media_assets
    (answer_id,user_id,family_id,book_project_id,person_id,
     asset_type,storage_path,meta_json)
  select new_answer_id,p.owner_user_id,s.family_id,p.id,s.person_id,
    fm.asset_type,fm.storage_path,
    jsonb_build_object('duration_seconds',fm.duration_seconds,
      'person_story_media_id',fm.id)
  from public.family_free_story_media fm
  where fm.story_id=s.id
  on conflict (answer_id,asset_type,storage_path) do nothing;
  if s.question_key in ('TY_TRIAL_CHILDHOOD01','TY_TRIAL_CHILDHOOD02','TY_TRIAL_CHILDHOOD03') then
    update public.user_questions set chapter='幼い頃',chapter_title_snapshot='幼い頃',
      question_text_snapshot=s.question_text,meta_json=coalesce(meta_json,'{}'::jsonb) || '{"include_in_book_body":true}'::jsonb where id=q.id;
  end if;
  update public.user_questions set status='answered',
    answered_at=coalesce(answered_at,now()) where id=q.id;
  return jsonb_build_object('status','linked','answer_id',new_answer_id);
end;
$function$;


-- The existing start boundary owns authorization and the production clock.
CREATE OR REPLACE FUNCTION family_private.begin_main_with_existing_checks(input_project_id uuid, input_subject_intent_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare c public.experience_contracts%rowtype; p public.book_projects%rowtype;
begin
  if not public.can_confirm_experience_intent(input_project_id) then
    raise exception 'Project access is required' using errcode = '42501';
  end if;
  if input_subject_intent_confirmed is distinct from true then raise exception 'The subject must choose to begin'; end if;
  select * into c from public.experience_contracts
    where book_project_id = input_project_id and payment_confirmed_at is not null and refund_confirmed_at is null
    for update;
  if c.order_id is null then raise exception 'An active v2 purchase is required'; end if;
  if c.production_started_at is null or now() > c.production_expires_at then raise exception 'Production period is not active'; end if;
  if exists (select 1 from public.experience_refund_requests where order_id = c.order_id) then
    raise exception 'A refund request is being processed';
  end if;
  if c.main_experience_started_at is not null then
    return jsonb_build_object('main_experience_started_at', c.main_experience_started_at);
  end if;
  select * into p from public.book_projects where id = input_project_id;
  if p.subject_person_id is distinct from c.subject_person_id then raise exception 'Subject mismatch'; end if;
  if coalesce(p.onboarding_ritual_step, '') not in ('chapter_complete', 'theme_intro', 'completed') then
    raise exception 'Finish the starting chapter before beginning the main experience';
  end if;
  update public.experience_contracts set main_experience_started_at = now(), main_started_by = auth.uid()
  where order_id = c.order_id returning * into c;
  return jsonb_build_object('main_experience_started_at', c.main_experience_started_at);
end;
$function$;
revoke all on function family_private.begin_main_with_existing_checks(uuid,boolean) from public,anon,authenticated;

create or replace function public.start_main_experience(input_project_id uuid,input_subject_intent_confirmed boolean)
returns jsonb language plpgsql security definer set search_path=public,auth as $start$
declare started jsonb;
begin
  started:=family_private.begin_main_with_existing_checks(input_project_id,input_subject_intent_confirmed);
  perform family_private.move_carried_childhood_answers(input_project_id);
  return started;
end
$start$;


-- The explicit choice RPC is currently available on TEST. Keep the original
-- consent and payment checks where that flow is installed.
do $install$
begin
  if to_regprocedure('public.start_main_experience_with_trial_choice(uuid,boolean,text)') is not null
    and exists(select 1 from pg_proc where oid=to_regprocedure('public.start_main_experience_with_trial_choice(uuid,boolean,text)')
      and md5(prosrc)='98c0ea820304e5b15db0c11c52875e9b') then
    execute $ddl$CREATE OR REPLACE FUNCTION public.start_main_experience_with_trial_choice(input_project_id uuid, input_subject_intent_confirmed boolean, input_trial_carry_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  contract public.experience_contracts%rowtype;
  has_childhood_trial boolean;
  started jsonb;
begin
  if auth.uid() is null or not public.can_confirm_experience_intent(input_project_id) then
    raise exception 'Project access is required' using errcode = '42501';
  end if;

  select * into contract
  from public.experience_contracts
  where book_project_id = input_project_id
    and payment_confirmed_at is not null
    and refund_confirmed_at is null
  for update;

  if contract.order_id is null then
    raise exception 'An active v2 purchase is required';
  end if;

  if contract.main_experience_started_at is not null then
    if contract.trial_carry_decision is distinct from input_trial_carry_decision then
      raise exception 'The trial choice cannot be changed after main start';
    end if;
    return jsonb_build_object(
      'main_experience_started_at', contract.main_experience_started_at,
      'trial_carry_decision', contract.trial_carry_decision
    );
  end if;

  select exists (
    select 1 from public.answers a
    join public.user_questions q on q.id = a.user_question_id
    where a.book_project_id = input_project_id
      and q.book_project_id = input_project_id
      and q.question_id in (
        'TY_TRIAL_CHILDHOOD01', 'TY_TRIAL_CHILDHOOD02', 'TY_TRIAL_CHILDHOOD03'
      )
      and q.meta_json->>'onboarding_group' = 'trial_experience'
  ) into has_childhood_trial;

  if has_childhood_trial then
    if input_trial_carry_decision is null
      or input_trial_carry_decision not in ('carry', 'do_not_carry') then
      raise exception 'Choose whether to carry the three stories';
    end if;
  elsif input_trial_carry_decision is not null then
    raise exception 'There are no childhood trial stories to carry';
  end if;

  -- Both writes happen within this RPC transaction. Any later error rolls
  -- back the main-start timestamp and the choice together.
  started := family_private.begin_main_with_existing_checks(input_project_id, input_subject_intent_confirmed);
  update public.experience_contracts
    set trial_carry_decision = input_trial_carry_decision
  where order_id = contract.order_id;

  if input_trial_carry_decision = 'carry' then
    perform family_private.move_carried_childhood_answers(input_project_id);
  end if;

  return started || jsonb_build_object('trial_carry_decision', input_trial_carry_decision);
end;
$function$;$ddl$;
  end if;
end
$install$;


commit;
