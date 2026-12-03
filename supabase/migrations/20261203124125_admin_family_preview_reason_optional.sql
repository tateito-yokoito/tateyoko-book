begin;

create or replace function public.admin_family_home_preview(input_account_id uuid, input_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  operator_id uuid := auth.uid();
  audit_reason text := nullif(btrim(input_reason), '');
  original_sub text := current_setting('request.jwt.claim.sub', true);
  original_claims text := current_setting('request.jwt.claims', true);
  household record;
  candidate record;
  person_ids uuid[] := '{}';
  self_id uuid;
  people jsonb := '[]';
  groups jsonb := '[]';
  relations jsonb := '[]';
  books jsonb := '[]';
  journey jsonb;
  work jsonb;
  access_data jsonb;
  questions jsonb;
  answer_count integer;
  audio_count integer;
  expires_at timestamptz := clock_timestamp() + interval '15 minutes';
begin
  if operator_id is null or public.is_tateyoko_admin() is distinct from true then
    raise insufficient_privilege;
  end if;
  if audit_reason is not null and length(audit_reason) not between 3 and 300 then
    raise exception 'Invalid preview reason' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = input_account_id
      and not coalesce(u.is_anonymous, false) and u.deleted_at is null)
    or exists (select 1 from public.admin_trash_entries t
      where t.entity_type = 'account' and t.entity_id = input_account_id) then
    raise insufficient_privilege;
  end if;

  -- Reuse the exact customer checks that resolve auth.uid(). The alternate
  -- identity exists only within this fixed set of database reads. It cannot
  -- call arbitrary RPCs, mint an access token, sign media or write as a customer.
  -- The outer request's identity is restored before recording the audit event.
  perform set_config('request.jwt.claim.sub', input_account_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', input_account_id, 'role', 'authenticated', 'is_anonymous', false
  )::text, true);

  select * into household from public.list_family_place_households() limit 1;
  if household.id is not null then
    select coalesce(array_agg((p->>'id')::uuid), '{}'), coalesce(jsonb_agg(jsonb_build_object(
      'id', p->'id', 'family_id', p->'family_id', 'display_name', p->'display_name',
      'gender', p->'gender', 'birth_year', p->'birth_year', 'death_year', p->'death_year',
      'is_deceased', p->'is_deceased'
    )), '[]') into person_ids, people
    from public.read_family_tree_people(household.id) p;

    select l.person_id into self_id from public.user_person_links l
      where l.user_id = input_account_id and l.role = 'self' and l.person_id = any(person_ids) limit 1;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'is_initial', g.is_initial, 'person_ids', g.person_ids
    )), '[]') into groups
      from public.list_family_home_groups(household.id) g;
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'person_a_id', r.person_a_id, 'person_b_id', r.person_b_id,
      'relation_type', r.relation_type, 'spouse_end_reason', r.spouse_end_reason
    ) order by r.created_at, r.id), '[]') into relations
      from public.family_person_relations r
      where r.family_id = household.id and r.archived_at is null
        and r.person_a_id = any(person_ids) and r.person_b_id = any(person_ids);

    for candidate in
      select b.id, b.owner_user_id, b.subject_person_id, p.display_name, s.support_role,
        b.onboarding_ritual_step, b.owner_user_id = input_account_id and b.subject_person_id = self_id as own_book
      from public.book_projects b
      join public.persons p on p.id = b.subject_person_id
      left join public.list_supported_story_projects() s on s.book_project_id = b.id
      where b.project_type = 'koebook' and b.status = 'active'
        and b.access_status in ('paid', 'zero_paid', 'gifted', 'legacy')
        and b.subject_person_id = any(person_ids)
        and (b.family_id = household.id or s.can_build_book)
        and not exists (select 1 from public.admin_trash_entries t
          where t.entity_type = 'book_project' and t.entity_id = b.id)
        and not exists (select 1 from public.voice_publications v
          where v.book_project_id = b.id and v.status = 'published')
      order by b.created_at desc, b.id
    loop
      begin
        work := public.get_book_work(candidate.id);
        if work is null or work->>'confirmed_at' is not null then continue; end if;

        if public.family_managed(candidate.id) then
          journey := public.family_journey(candidate.id);
        elsif candidate.own_book then
          -- The app's personal legacy fallback has no family journey.
          select jsonb_build_object(
            'paid', true, 'production_started_at', c.production_started_at,
            'main_started_at', c.main_experience_started_at,
            'can_create', public.experience_data_allowed(candidate.id, true),
            'refunded', c.refund_confirmed_at is not null
          ) into access_data from public.experience_contracts c where c.book_project_id = candidate.id
          order by (c.refund_confirmed_at is null) desc, c.created_at desc limit 1;
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', q.id, 'sequence_order', q.sequence_order, 'group', q.meta_json->>'onboarding_group',
            'theme_code', q.meta_json->>'theme_code', 'available', true,
            'answered', q.status = 'answered', 'skipped', q.status = 'skipped'
          ) order by q.sequence_order, q.id), '[]') into questions
          from public.user_questions q where q.book_project_id = candidate.id and q.is_active;
          journey := jsonb_build_object(
            'role', 'subject', 'ritual_step', candidate.onboarding_ritual_step,
            'access', coalesce(access_data, jsonb_build_object('paid', true)), 'questions', questions
          );
        else
          continue;
        end if;
      exception when insufficient_privilege then
        continue;
      end;

      if journey is null or not coalesce(journey->>'role' = 'subject'
        or (journey->>'can_produce')::boolean, false) then continue; end if;

      -- The browser receives status and counts. It never receives answer text,
      -- question wording, media paths, user credentials or sharing settings.
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', q->'id', 'sequence_order', q->'sequence_order', 'group', q->'group', 'theme_code', q->'theme_code',
        'available', q->'available', 'answered', q->'answered', 'skipped', q->'skipped'
      ) order by ord), '[]') into questions
      from jsonb_array_elements(coalesce(journey->'questions', '[]')) with ordinality as x(q, ord);

      if journey ? 'answers' then
        answer_count := jsonb_array_length(journey->'answers');
        select count(*) into audio_count
          from jsonb_array_elements(journey->'answers') a
          cross join lateral jsonb_array_elements(a->'media') m where m->>'kind' = 'audio';
      else
        select count(*) into answer_count from public.answers a
          where a.book_project_id = candidate.id and a.user_id = input_account_id;
        select count(*) into audio_count from public.media_assets m
          join public.answers a on a.id = m.answer_id
          where a.book_project_id = candidate.id and a.user_id = input_account_id and m.asset_type = 'audio';
      end if;

      access_data := journey->'access';
      books := books || jsonb_build_array(jsonb_build_object(
        'id', candidate.id, 'personId', candidate.subject_person_id, 'name', candidate.display_name,
        'supportRole', case when candidate.owner_user_id = input_account_id then 'facilitator' else candidate.support_role end,
        'answerCount', answer_count, 'audioCount', audio_count,
        'workspace', jsonb_build_object(
          'role', journey->'role', 'can_produce', journey->'can_produce',
          'can_invite', journey->'can_invite', 'ritual_step', journey->'ritual_step',
          'access', jsonb_build_object(
            'paid', access_data->'paid', 'production_started_at', access_data->'production_started_at',
            'main_started_at', access_data->'main_started_at', 'can_create', access_data->'can_create',
            'refunded', access_data->'refunded'
          ), 'questions', questions
        )
      ));
    end loop;
  end if;

  perform set_config('request.jwt.claim.sub', coalesce(original_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(original_claims, ''), true);

  insert into public.admin_audit_logs(admin_user_id, action, entity_type, entity_id, metadata)
  values (operator_id, 'family_home_preview_opened', 'account', input_account_id,
    jsonb_build_object('family_id', household.id, 'expires_at', expires_at)
    || jsonb_strip_nulls(jsonb_build_object('reason', audit_reason)));

  return jsonb_build_object(
    'family_id', household.id, 'can_manage', household.can_manage, 'self_id', self_id,
    'people', people, 'groups', groups, 'relations', relations, 'books', books, 'expires_at', expires_at
  );
end;
$$;

revoke all on function public.admin_family_home_preview(uuid,text) from public, anon;
grant execute on function public.admin_family_home_preview(uuid,text) to authenticated;

commit;
