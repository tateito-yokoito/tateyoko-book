begin;

alter table family_private.first_story_sharing
  add column book_stories_enabled boolean not null default false;

-- The person's existing year-ring settings are authoritative once explicitly
-- enabled from BOOK. Earlier choices for free stories alone preserve legacy BOOK access.
create function family_private.book_nenrin_scope_allows(input_project uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.family_place_access_allowed() and family_private.tree_member(person.family_id,auth.uid())
    and family_private.family_record_scope_allows(person.family_id,area.scope,area.group_ids)
  from public.book_projects project
  join public.persons person on person.id=project.subject_person_id
  join family_private.first_story_sharing area on area.person_id=person.id and area.book_stories_enabled
  where project.id=input_project;
$$;

create function public.set_book_nenrin_audience(input_project uuid,input_scope text,input_groups uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare subject uuid;
begin
  select p.subject_person_id into subject from public.book_projects p
    where p.id=input_project and p.status='active'
      and public.family_ring_is_self(p.subject_person_id);
  if subject is null then raise insufficient_privilege; end if;
  perform public.set_family_person_ring_area(subject,input_scope,input_groups);
  update family_private.first_story_sharing set book_stories_enabled=true where person_id=subject;
end;
$$;

revoke all on function family_private.book_nenrin_scope_allows(uuid) from public,anon,authenticated;
revoke all on function public.set_book_nenrin_audience(uuid,text,uuid[]) from public,anon,authenticated;
grant execute on function public.set_book_nenrin_audience(uuid,text,uuid[]) to authenticated;

create or replace function public.family_person_ring_area(input_person uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.family_trial_story_sharing_choices(input_person)||jsonb_build_object(
    'can_edit',true,'book_stories_enabled',coalesce(area.book_stories_enabled,false))
  from (select input_person as id) person
  left join family_private.first_story_sharing area on area.person_id=person.id
  where public.family_ring_is_self(input_person);
$$;

create or replace function public.shared_story_recipient_can_view(input_book_project_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(family_private.book_nenrin_scope_allows(input_book_project_id),
    exists (
      select 1 from public.story_sharing_preferences pref
      join public.story_share_recipients r on r.sharing_preference_id=pref.id
      where pref.book_project_id=input_book_project_id and r.recipient_user_id=auth.uid()
        and r.status='active' and r.recipient_phase in ('live','both')
        and ((r.source='family' and pref.family_sharing_enabled)
          or (r.source in ('direct','selected','supporter') and pref.selected_sharing_enabled))
    ) or exists (
      select 1 from public.book_projects p
      join public.story_sharing_preferences pref on pref.book_project_id=p.id
      join public.family_memberships m on m.family_id=p.family_id
      where p.id=input_book_project_id and pref.family_sharing_enabled
        and m.user_id=auth.uid() and m.status='active'
    ));
$$;

-- Keep draft text and related storage behind the same boundary as saved text.
create or replace function public.family_ring_answer_readable(input_answer_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select not exists (
    select 1 from public.answers a
    left join public.book_projects p on p.id=a.book_project_id
    left join public.family_ring_story_editions e on e.answer_id=a.id
    cross join lateral (select family_private.book_nenrin_scope_allows(p.id) as in_scope) scope
    where a.id=input_answer_id
      and not coalesce(public.family_ring_is_self(coalesce(a.subject_person_id,p.subject_person_id)),false)
      and not (a.book_project_id is null and a.subject_person_id is null and a.user_id=auth.uid())
      and not public.book_private_review_allowed(a.id)
      and (
        a.access_override='private_forever' or a.answer_personal_only or e.visibility='private'
        or (scope.in_scope is not null
          and not family_private.manages_book_answers(p.id,auth.uid())
          and not (scope.in_scope and p.status='active' and exists (
            select 1 from public.user_questions q
            where q.id=a.user_question_id and q.book_project_id=p.id
              and (q.status='answered' or q.answered_at is not null)
          )))
      ));
$$;

create function family_private.book_nenrin_shared_answer(input_answer uuid,input_project uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select family_private.book_nenrin_scope_allows(input_project) is true
    and public.experience_data_allowed(input_project,false)
    and public.person_story_linked_answer_readable(input_answer)
    and public.family_ring_answer_readable(input_answer);
$$;
revoke all on function family_private.book_nenrin_shared_answer(uuid,uuid) from public,anon,authenticated;

-- A BOOK's production manager is an explicit role, independent of being a
-- family viewer. Give that role the same read boundary in BOOK and in nenrin.
create function public.book_nenrin_producer_answer(input_answer uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.answers a
    where a.id=input_answer
      and family_private.book_nenrin_scope_allows(a.book_project_id) is not null
      and family_private.manages_book_answers(a.book_project_id,auth.uid())
      and public.experience_data_allowed(a.book_project_id,false)
      and public.person_story_linked_answer_readable(a.id)
      and public.family_ring_answer_readable(a.id));
$$;
revoke all on function public.book_nenrin_producer_answer(uuid) from public,anon,authenticated;
grant execute on function public.book_nenrin_producer_answer(uuid) to authenticated;

create policy book_nenrin_producer_answer_select on public.answers for select to authenticated
  using (public.book_nenrin_producer_answer(id));
create policy book_nenrin_producer_media_select on public.media_assets for select to authenticated
  using (public.book_nenrin_producer_answer(answer_id));

create or replace function public.family_answer_visible(a uuid,u uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
  select u=auth.uid() and public.family_ring_answer_readable(a)
    and exists (select 1 from public.answers x where x.id=a
      and public.person_story_linked_answer_readable(x.id)
      and (public.book_private_review_allowed(x.id) or public.book_nenrin_producer_answer(x.id)
        or public.family_creator(x.book_project_id,u)
        or (x.access_override<>'private_forever' and public.shared_story_recipient_can_view(x.book_project_id))));
$$;

-- Reuse the existing year-ring projection and its media policies.
create or replace function public.family_ring_delegated_book_answers(input_person_id uuid)
returns setof jsonb language sql volatile security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id',a.id,'ring_can_edit',role.can_edit,'ring_can_lock',family_private.manages_book_answers(p.id,auth.uid()),'book_project_id',a.book_project_id,'user_question_id',a.user_question_id,
    'question_id',a.question_id,'sequence_order',a.sequence_order,'selected_style',a.selected_style,
    'transcript_edited',a.transcript_edited,'transcript_readable',a.transcript_readable,
    'transcript_clean',a.transcript_clean,'text_revision',a.text_revision,
    'access_override',case when a.answer_personal_only then 'private_forever' else a.access_override end,
    'ring_question',case when q.id is not null then jsonb_build_object(
      'id',q.id,'question_id',q.question_id,'question_text_snapshot',q.question_text_snapshot,
      'custom_question_text',q.custom_question_text,'chapter',q.chapter,'status',q.status,
      'answered_at',q.answered_at,'meta_json',jsonb_build_object('include_in_book_body',q.meta_json->'include_in_book_body')) end,
    'ring_has_media',media.total>0,'ring_has_audio',media.audio>0,'ring_photo_count',media.photos,
    'ring_frozen',exists (select 1 from public.book_work_manifests w where w.book_project_id=p.id
      and w.confirmed_at is not null and a.id=any(w.answer_ids)))
  from public.book_projects p
  join public.answers a on a.book_project_id=p.id and a.subject_person_id=p.subject_person_id
  left join public.user_questions q on q.id=a.user_question_id and q.book_project_id=p.id
  cross join lateral (
    select count(*) as total, count(*) filter(where m.asset_type='audio') as audio,
      count(*) filter(where m.asset_type='photo') as photos
    from (
      select asset_type from public.media_assets where answer_id=a.id
      union all select asset_type from public.family_ring_story_media where answer_id=a.id
      union all select 'video' from public.video_stories where source_answer_id=a.id and status='ready'
    ) m
  ) media
  cross join lateral (select public.family_ring_book_editor_allowed(a.id)
    and family_private.family_ring_book_editor_delegate(a.id,p.id) as can_edit) role
  where p.subject_person_id=input_person_id and p.status='active' and p.access_status in ('paid','zero_paid','gifted','legacy')
    and (role.can_edit or (public.family_place_access_allowed()
      and a.id is not null and (q.status='answered' or q.answered_at is not null)
      and family_private.book_nenrin_shared_answer(a.id,p.id)));
$$;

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
      and public.family_ring_answer_readable(a.id)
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
    case when a.access_override='private_forever' or a.answer_personal_only then 'private'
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
    and public.family_ring_answer_readable(a.id)
    and (family_private.book_nenrin_shared_answer(a.id,p.id)
      or family_private.family_ring_book_editor_delegate(a.id,a.book_project_id) or (
      (family.owner_user_id=auth.uid()
      or public.family_ring_is_self(e.person_id)
      or public.person_story_co_manager_allowed(e.person_id))
    and (e.visibility='family' or public.family_ring_is_self(e.person_id))));
$$;

create or replace function public.family_ring_delegated_media_readable(bucket text, object_path text)
returns boolean language sql volatile security definer
set search_path = ''
as $$
  select auth.uid() is not null and bucket in ('audio','photos') and exists(
    select 1 from public.media_assets m join public.answers a on a.id=m.answer_id
    where m.storage_path=object_path and m.asset_type=case bucket when 'audio' then 'audio' else 'photo' end
      and (family_private.book_nenrin_shared_answer(a.id,a.book_project_id)
        or (public.family_ring_book_editor_allowed(a.id)
          and family_private.family_ring_book_editor_delegate(a.id,a.book_project_id))));
$$;

commit;
