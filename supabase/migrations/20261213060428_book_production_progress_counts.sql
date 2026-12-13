begin;

create function family_private.book_production_counts(project uuid)
returns jsonb language sql stable set search_path = '' as $$
  with questions as materialized (
    select q.id,q.question_id,
      case
        when coalesce(q.meta_json->>'onboarding_group',c.meta_json->>'onboarding_group')='trial_experience'
          or coalesce(q.meta_json->>'question_role',c.meta_json->>'question_role')='trial_experience' then 'trial'
        when coalesce(q.meta_json->>'question_role',c.meta_json->>'question_role') in ('custom_story','theme_extra','opening_free')
          or q.question_id ~ '^(CUSTOM_|BOOK_OPTIONAL_)' or q.meta_json ? 'theme_extra_id' then 'extra'
        when coalesce(q.meta_json->>'include_in_book_body',c.meta_json->>'include_in_book_body','true')='false'
          and q.question_id not in ('TY_ONB01','TY_ONB02','TY_ONB03') then 'extra'
        else 'main'
      end as kind
    from public.user_questions q left join public.questions c on c.id=q.question_id
    where q.book_project_id=project and q.is_active
  ), eligible_answers as materialized (
    select a.* from public.answers a
    where a.book_project_id=project and public.book_answer_can_be_included(a.id)
  ), saved as materialized (
    select a.id,a.created_at,coalesce(q.id,legacy.id) as assigned_id,
      coalesce(q.kind,legacy.kind,
        case when c.meta_json->>'onboarding_group'='trial_experience' or c.meta_json->>'question_role'='trial_experience' then 'trial'
          when c.id is not null and coalesce(c.meta_json->>'include_in_book_body','true')='true'
            and coalesce(c.meta_json->>'question_role','') not in ('custom_story','theme_extra','opening_free') then 'legacy'
          else 'extra' end) as kind,
      a.question_id
    from eligible_answers a
    left join questions q on q.id=a.user_question_id
    left join lateral (
      select (array_agg(x.id))[1] id, min(x.kind) kind from questions x
        where a.user_question_id is null and x.question_id=a.question_id having count(*)=1
    ) legacy on true
    left join public.questions c on c.id=a.question_id
    where coalesce(nullif(btrim(a.transcript_raw),''), nullif(btrim(a.transcript_edited),''),
        nullif(btrim(a.transcript_clean),''),nullif(btrim(a.transcript_readable),''),nullif(btrim(a.transcript_essay),'')) is not null
  ), work as (
    select w.answer_ids from public.book_work_manifests w where w.book_project_id=project
  ), photo_refs as (
    select 'upload:'||m.storage_path as source,m.answer_id,m.created_at,
      m.meta_json#>>'{book_layout,placement}' is distinct from 'excluded' as paper
    from public.media_assets m join eligible_answers a on a.id=m.answer_id
    where m.asset_type='photo' and m.storage_path <> ''
    union all
    select 'record:'||r.asset_id,r.answer_id,r.created_at,true
    from family_private.book_record_photos r join eligible_answers a on a.id=r.answer_id
    where r.book_project_id=project and family_private.book_record_photo_source(r.id) is not null
  )
  select jsonb_build_object(
    'mainTotal',nullif((select count(*) from questions where kind='main'),0),
    'mainAnswered',(select case when exists(select from questions where kind='main')
      then count(distinct assigned_id) filter(where kind='main')
      else count(distinct question_id) filter(where kind='legacy') end from saved),
    'trialAnswered',(select count(distinct coalesce(assigned_id::text,question_id)) from saved where kind='trial'),
    'extraStories',(select count(*) from saved where kind='extra'),
    'savedStories',(select count(*) from saved where kind<>'trial'),
    'selectedStories',(select count(*) from saved s where s.id=any(w.answer_ids)),
    'photoCount',count(distinct p.source),
    'selectedPhotos',case when w.answer_ids is not null then count(distinct p.source) filter(where p.paper and p.answer_id=any(w.answer_ids)) end,
    'lastSavedAt',greatest((select max(created_at) from saved),max(p.created_at))
  )
  from (select 1) anchor left join work w on true left join photo_refs p on true
  group by w.answer_ids;
$$;
revoke all on function family_private.book_production_counts(uuid) from public, anon, authenticated;

-- Reuse the existing service-only listing, preserving its intake and ordering.
alter function public.list_book_operations_progress(boolean) set schema family_private;
revoke all on function family_private.list_book_operations_progress(boolean) from public, anon, authenticated, service_role;

create function public.list_book_operations_progress(input_test boolean)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select case when (entry->>'started')::boolean
    and not (entry->>'isClosed')::boolean
    and not (entry->>'bookCompleted')::boolean
    and entry->>'bookOpsStatus' is null
    and entry->>'bookId' is not null
    then entry || jsonb_build_object('productionProgress',
      family_private.book_production_counts((entry->>'bookId')::uuid))
    else entry end
  from family_private.list_book_operations_progress(input_test) as cases(entry);
$$;
revoke all on function public.list_book_operations_progress(boolean) from public, anon, authenticated;
grant execute on function public.list_book_operations_progress(boolean) to service_role;

commit;
