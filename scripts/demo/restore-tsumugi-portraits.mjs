import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { extendedPublicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';

const production = 'wquxjeqkumossjxehdop';
const test = 'zpswxefgfabzvxdbtyvq';
const familyId = 'f8072a5f-1459-467e-8bc6-ab877736d746';
const editorEmail = 'sugawara@saltlight.co.jp';
const bucket = 'family-person-portraits';
const [ref, linkedDirectory, source, lockScript] = process.argv.slice(2);
assert.ok([production, test].includes(ref), 'Unexpected Supabase environment');
assert.match(source, /^[0-9a-f]{40}$/);
assert.equal(readFileSync(resolve(linkedDirectory, 'supabase/.temp/project-ref'), 'utf8').trim(), ref);
const cli = process.env.QA_SUPABASE_CLI;
assert.ok(cli, 'Set QA_SUPABASE_CLI to the Supabase CLI');
function command(executable, args, options) {
  try {
    return execFileSync(executable, args, { encoding:'utf8', stdio:['ignore','pipe','pipe'], ...options }).trim();
  } catch {
    throw new Error(`${executable.split('/').at(-1)} could not complete ${args.slice(0,2).join(' ')}`);
  }
}
function assertLock() {
  if (ref === production) command(process.execPath, [lockScript, 'assert']);
}
function sql(query) {
  const output = command(cli, ['db','query','--linked','-o','json',query], {cwd:linkedDirectory});
  return JSON.parse(output.slice(output.indexOf('{'))).rows;
}
const quoted = value => "'" + value.replaceAll("'", "''") + "'";
const toUuid = hash => hash.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
const personId = key => toUuid(createHash('md5').update(familyId + ':' + key).digest('hex'));
const gitAsset = path => execFileSync('git',['show',source + ':' + path],{stdio:['ignore','pipe','pipe']});
const people = new Map(extendedPublicFamilyDemoTree().people.map(person => [person.id, person.display_name]));
const config = gitAsset('src/lib/familyPlacePublicDemo.js').toString();
const mappings = [...config.matchAll(/\['([a-z-]+)','\/(site\/tsumugi-demo-[a-z-]+\.jpg)'\]/g)];
assert.ok(mappings.length > 0 && mappings.every(([, key]) => people.has(key)), 'Missing canonical profile mapping');
const byId = new Map(mappings.map(([, key, asset]) => [personId(key), {name:people.get(key), asset}]));
assert.equal(byId.size, mappings.length);
const ids = [...byId.keys()].map(quoted).join(',');
const scope = `p.family_id='${familyId}'::uuid and p.id in (${ids})
  and exists(select 1 from public.families f join auth.users u on u.id=f.owner_user_id
    where f.id=p.family_id and lower(u.email)='${editorEmail}' and u.email_confirmed_at is not null and u.deleted_at is null)`;
assertLock();
const [owner] = sql(`select u.id from auth.users u join public.families f on f.owner_user_id=u.id
  where f.id='${familyId}'::uuid and lower(u.email)='${editorEmail}' and u.email_confirmed_at is not null and u.deleted_at is null`);
assert.match(owner?.id || '', /^[0-9a-f-]{36}$/);
const before = sql(`select p.id, p.display_name, p.portrait_storage_path, p.portrait_source_storage_path from public.persons p where ${scope}`);
assert.equal(before.length, mappings.length, 'Registered people did not match the public demo');
for (const row of before) assert.equal(row.display_name, byId.get(row.id).name, 'Person no longer matches the demo fixture');

const keys = JSON.parse(command(cli,['projects','api-keys','--project-ref', ref, '-o','json']));
const service = createClient(`https://${ref}.supabase.co`, keys.find(key => key.name === 'service_role').api_key,
  {auth:{persistSession:false,autoRefreshToken:false}});
const storage = service.storage.from(bucket);
const pending = [];
for (const row of before) {
  if (row.portrait_storage_path || row.portrait_source_storage_path) continue;
  const asset = gitAsset('public/' + byId.get(row.id).asset);
  assert.ok(asset.length && asset[0] === 0xff && asset[1] === 0xd8, 'Expected a JPEG portrait');
  const hash = createHash('sha256').update(asset).digest('hex');
  const path = `${owner.id}/${row.id}/${toUuid(hash.slice(0,32))}.jpg`;
  assertLock();
  const upload = await storage.upload(path, asset, {contentType:'image/jpeg', upsert:false, cacheControl:'0'});
  if (upload.error && !['409','Duplicate'].includes(String(upload.error.statusCode || upload.error.error))) {
    throw new Error('Unable to import a demo portrait');
  }
  const downloaded = await storage.download(path);
  assert.ok(downloaded.data && !downloaded.error, 'Portrait could not be read back');
  assert.equal(createHash('sha256').update(Buffer.from(await downloaded.data.arrayBuffer())).digest('hex'), hash);
  pending.push([row.id,path]);
}

let restored = 0;
if (pending.length) {
  assertLock();
  const values = pending.map(([id,path]) => `('${id}'::uuid,${quoted(path)})`).join(',');
  const rows = sql(`with files(id,path) as (values ${values}),
    updated as (
      update public.persons p set portrait_storage_path=files.path, portrait_source_storage_path=files.path
      from files where p.id=files.id and ${scope}
        and p.portrait_storage_path is null and p.portrait_source_storage_path is null
        and exists(select from storage.objects o where o.name=files.path and o.bucket_id='${bucket}')
      returning p.id
    ) select count(*)::integer as restored from updated`);
  restored = rows[0].restored;
}
const after = sql(`select count(*)::integer as total,
  count(*) filter(where p.portrait_storage_path is not null)::integer as visible
  from public.persons p where ${scope}`);
assert.equal(after[0].total, before.length);
assert.equal(after[0].visible, before.length, 'Some original portraits still have no display image');
console.log(JSON.stringify({restored, previouslySet:before.length - pending.length, visible:after[0].visible}));
