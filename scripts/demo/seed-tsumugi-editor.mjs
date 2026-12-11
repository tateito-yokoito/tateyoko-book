import { extendedPublicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';

const editorEmail = 'sugawara@saltlight.co.jp';
const familyId = 'f8072a5f-1459-467e-8bc6-ab877736d746';
const tree = extendedPublicFamilyDemoTree();
const quote = value => `'${value.replaceAll("'", "''")}'`;
const dryRun = process.argv.includes('--check');

// The production release must run this generated SQL inside the shared lock.
// The fixture is only inserted once; reruns preserve edits made in the app.
process.stdout.write(`begin;
do $seed$
declare
  editor uuid;
  tree_id constant uuid := '${familyId}';
  fixture jsonb := ${quote(JSON.stringify(tree))}::jsonb;
  existing_owner uuid;
  self_id constant uuid := md5('${familyId}:self')::uuid;
begin
  select id into strict editor from auth.users
    where lower(email) = '${editorEmail}' and email_confirmed_at is not null and deleted_at is null;
  perform pg_advisory_xact_lock(hashtextextended(tree_id::text, 0));
  select owner_user_id into existing_owner from public.families where id=tree_id;
  if not found then
    -- The managed demo is provisioned by operations, outside the self-service creation allowance.
    insert into public.families(id, name) values(tree_id, '紡木家');
    update public.families set owner_user_id=editor where id=tree_id;
    insert into public.persons(id, family_id, display_name, family_name, given_name, gender,
      birth_year, birth_month, birth_day, death_year, is_deceased, notes)
    select md5(tree_id::text || ':' || person.id)::uuid, tree_id, person.display_name,
      person.family_name, person.given_name, person.gender, person.birth_year, person.birth_month,
      person.birth_day, person.death_year, person.death_year is not null, person.notes
    from jsonb_to_recordset(fixture->'people') as person(id text, display_name text, family_name text,
      given_name text, gender text, birth_year integer, birth_month smallint, birth_day smallint,
      death_year integer, notes text);

    insert into public.family_person_relations(id, family_id, person_a_id, person_b_id, relation_type)
    select md5(tree_id::text || ':relation:' || relation.id)::uuid, tree_id,
      case when relation.relation_type='spouse' then least(ids.a,ids.b) else ids.a end,
      case when relation.relation_type='spouse' then greatest(ids.a,ids.b) else ids.b end, relation.relation_type
    from jsonb_to_recordset(fixture->'relations') as relation(id text, person_a_id text, person_b_id text, relation_type text)
    cross join lateral (select md5(tree_id::text || ':' || relation.person_a_id)::uuid as a,
      md5(tree_id::text || ':' || relation.person_b_id)::uuid as b) ids;

    insert into public.user_person_links(user_id, person_id, role) values(editor, self_id, 'self');
  elsif existing_owner is distinct from editor then
    raise exception '紡木家の編集者が一致しません';
  end if;
  if not exists(select 1 from public.user_person_links l join public.persons p on p.id = l.person_id
      where l.user_id=editor and l.role='self' and l.person_id=self_id and p.family_id=tree_id) then
    raise exception '紡木家で編集者に紐づく人物を確認できません';
  end if;
  insert into public.family_place_early_access(user_id) values(editor) on conflict do nothing;
  perform set_config('request.jwt.claim.sub', editor::text, true);
  perform public.ensure_initial_family_group(tree_id);
  if not exists(select 1 from public.list_family_household_picker_registered_people() as home where home.id=tree_id and home.can_manage) then
    raise exception '紡木家が編集者の家族アプリに表示されません';
  end if;
  if not exists(select 1 from public.read_family_tree_people(tree_id) as person where person->>'id'=self_id::text) then
    raise exception '紡木家の人物を表示できません';
  end if;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
  if exists(select 1 from public.list_family_household_picker_registered_people() as home where home.id=tree_id) then
    raise exception '編集者以外の家族アプリに紡木家が表示されています';
  end if;
end
$seed$;
${dryRun ? 'rollback' : 'commit'};
`);
