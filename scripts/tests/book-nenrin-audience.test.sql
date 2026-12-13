-- Run against the shared TEST database using its administrative SQL connection.
-- Every fixture and visibility change is rolled back.
begin;
select public.require_commerce_mode('test');

do $test$
declare
  narrator uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  in_group uuid:=gen_random_uuid();
  tree_only uuid:=gen_random_uuid();
  future uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  tree uuid:=gen_random_uuid();
  other_tree uuid:=gen_random_uuid();
  subject uuid:=gen_random_uuid();
  project uuid:=gen_random_uuid();
  group_id uuid:=gen_random_uuid();
  other_group uuid:=gen_random_uuid();
  saved_question uuid:=gen_random_uuid();
  draft_question uuid:=gen_random_uuid();
  story uuid:=gen_random_uuid();
  draft uuid:=gen_random_uuid();
  question_key text:='qa_nenrin_'||replace(gen_random_uuid()::text,'-','');
  path text:=narrator||'/nenrin-qa.m4a';
  stage text;
  viewer uuid;
  expected boolean;
  area jsonb;
begin
  insert into auth.users(id,email)
    select actor,'qa-nenrin-'||actor||'@example.invalid'
    from unnest(array[narrator,manager,in_group,tree_only,future,outsider]) actor;
  insert into public.profiles(id,email,name)
    select actor,'qa-nenrin-'||actor||'@example.invalid','架空のテスト利用者'
    from unnest(array[narrator,manager,in_group,tree_only,future,outsider]) actor
    on conflict (id) do nothing;
  insert into public.families(id,name,owner_user_id)
    values(tree,'架空の家系図',narrator),(other_tree,'別の架空家系図',outsider);
  insert into public.persons(id,family_id,display_name) values(subject,tree,'架空の本人');
  insert into public.user_person_links(user_id,person_id,role) values(narrator,subject,'self');
  insert into public.persons(family_id,display_name) values(tree,'架空のグループ参加者'),(tree,'架空の家系図参加者'),(tree,'架空の後日参加者');
  insert into public.family_memberships(family_id,user_id,person_id,status,accepted_at)
    select tree,membership.actor,p.id,'active',now()
    from (values(in_group,'架空のグループ参加者'),(tree_only,'架空の家系図参加者')) membership(actor,name)
    join public.persons p on p.family_id=tree and p.display_name=membership.name;
  insert into family_private.household_invites(token_hash,family_id,person_id,issuer_id,recipient_user_id,include_family,books,accepted_at,accepted_by)
    select decode(replace(gen_random_uuid()::text,'-',''),'hex'),tree,m.person_id,narrator,m.user_id,true,'[]',now(),m.user_id
    from public.family_memberships m where m.family_id=tree;
  insert into family_private.sharing_groups(id,family_id,name,created_by)
    values(group_id,tree,'架空の家族グループ',narrator),(other_group,other_tree,'別の架空グループ',outsider);
  insert into family_private.sharing_group_members(group_id,user_id,is_admin)
    values(group_id,narrator,true),(group_id,in_group,false),(other_group,outsider,true);
  insert into public.book_projects(id,family_id,owner_user_id,subject_person_id,title,status,access_status)
    values(project,tree,manager,subject,'架空のBOOK','active','paid');
  insert into public.project_supporters(book_project_id,supporter_user_id,status,can_build_book,meta_json)
    values(project,manager,'active',true,'{"support_role":"co_manager"}');
  insert into public.family_subject_bindings(person_id,subject_user_id,initiated_by,claimed_at,production_mode)
    values(subject,narrator,narrator,now(),'self');
  insert into public.questions(id,sequence_order,content) values(question_key,93001,'架空の問い'),(question_key||'_draft',93002,'架空の下書きの問い');
  insert into public.user_questions(id,user_id,question_id,sequence_order,book_project_id,status,answered_at)
    values(saved_question,narrator,question_key,1,project,'answered',now()),
      (draft_question,narrator,question_key||'_draft',2,project,'pending',null);
  insert into public.answers(id,user_id,question_id,sequence_order,book_project_id,subject_person_id,user_question_id,transcript_edited,access_override)
    values(story,narrator,question_key,1,project,subject,saved_question,'年輪に反映する語り','inherit'),
      (draft,narrator,question_key||'_draft',2,project,subject,draft_question,'未保存の語り','inherit');
  insert into public.media_assets(answer_id,book_project_id,user_id,asset_type,storage_path)
    values(story,project,narrator,'audio',path);
  insert into public.family_ring_story_editions(answer_id,book_project_id,person_id,body,visibility)
    values(story,project,subject,'年輪側で整えた語り','family');

  for stage in select unnest(array['group','tree','private','locked','unlocked'])
  loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',narrator,'role','authenticated','is_anonymous',false)::text,true);
    execute 'set local role authenticated';
    if stage='group' then
      area:=public.family_person_ring_area(subject);
      if area->>'scope' <> 'group' or not (area->'group_ids' ? group_id::text) then
        raise exception 'A joined group should be the initial choice: %',area;
      end if;
      begin
        perform public.set_book_nenrin_audience(project,'group',array[other_group]);
        raise exception 'Cross-household group was accepted';
      exception when insufficient_privilege then null;
      end;
      perform public.set_book_nenrin_audience(project,'group',array[group_id]);
      area:=public.family_person_ring_area(subject);
      if area->>'scope' <> 'group' or not (area->'group_ids' ? group_id::text)
        or area->>'book_stories_enabled' <> 'true' then
        raise exception 'BOOK choice did not reach the nenrin setting: %',area;
      end if;
    elsif stage in ('tree','private') then
      -- Mutate from the year-ring settings to verify the opposite direction.
      perform public.set_family_person_ring_area(subject,stage,'{}');
    elsif stage='locked' then
      perform public.set_family_person_ring_area(subject,'tree','{}');
      perform public.set_book_answer_lock(project,story,true,false);
    else
      perform public.set_book_answer_lock(project,story,false,true);
    end if;
    execute 'reset role';

    if stage='tree' then
      insert into public.family_memberships(family_id,user_id,person_id,status,accepted_at)
        select tree,future,p.id,'active',now() from public.persons p
        where p.family_id=tree and p.display_name='架空の後日参加者';
      insert into family_private.household_invites(token_hash,family_id,person_id,issuer_id,recipient_user_id,include_family,books,accepted_at,accepted_by)
        select decode(replace(gen_random_uuid()::text,'-',''),'hex'),tree,m.person_id,narrator,future,true,'[]',now(),future
        from public.family_memberships m where m.family_id=tree and m.user_id=future;
    end if;

    foreach viewer in array array[narrator,manager,in_group,tree_only,future,outsider]
    loop
      expected:=viewer in (narrator,manager)
        or (stage='group' and viewer=in_group)
        or (stage in ('tree','unlocked') and viewer in (in_group,tree_only,future));
      perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated','is_anonymous',false)::text,true);
      execute 'set local role authenticated';
      if exists(select 1 from public.answers where id=story and transcript_edited='年輪に反映する語り') <> expected then
        raise exception 'BOOK answer visibility % actor % expected % (self %, creator %, audience %, readable %, lock %, visible %)',stage,
          case viewer when narrator then 'narrator' when manager then 'manager' when in_group then 'group' when tree_only then 'tree' when future then 'future' else 'outsider' end,
          expected,public.family_ring_is_self(subject),public.family_creator(project),public.shared_story_recipient_can_view(project),
          public.family_ring_answer_readable(story),public.book_private_review_allowed(story),public.family_answer_visible(story);
      end if;
      if exists(select 1 from public.family_ring_edited_stories(subject) e where e.answer_id=story and e.visibility=case when stage='locked' then 'private' else 'family' end) <> expected then
        raise exception 'Nenrin edition visibility % actor % expected %',stage,viewer,expected;
      end if;
      if viewer not in (narrator,manager) then
        if exists(select 1 from public.family_ring_delegated_book_answers(subject) row
          where row->>'id'=story::text and row->>'ring_can_edit'='false'
            and row->>'transcript_edited'='年輪に反映する語り') <> expected then
          raise exception 'Nenrin BOOK projection % actor % expected %',stage,viewer,expected;
        end if;
        if exists(select 1 from public.answers where id=draft)
          or exists(select 1 from public.family_ring_delegated_book_answers(subject) row where row->>'id'=draft::text) then
          raise exception 'Draft escaped its owner and manager boundary';
        end if;
        if public.family_ring_delegated_media_readable('audio',path) <> expected
          or (public.family_ring_storage_readable('audio',path) and not expected) then
          raise exception 'Audio visibility % actor % expected %',stage,viewer,expected;
        end if;
        begin
          perform public.set_book_nenrin_audience(project,'tree','{}');
          raise exception 'Viewer changed the narrator settings';
        exception when insufficient_privilege then null;
        end;
      end if;
      execute 'reset role';
    end loop;
  end loop;
end;
$test$;
select 'group, tree, future member, private, lock, unlock, drafts, audio and write rights verified' as result;
rollback;
