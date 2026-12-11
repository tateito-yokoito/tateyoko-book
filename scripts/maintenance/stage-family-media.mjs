// Isolated TEST only. Retain the journal and original bytes outside the checkout.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const ref = 'zpswxefgfabzvxdbtyvq';
assert.equal(process.env.QA_RELEASE_TEST_REF, ref);
const dir = process.env.FAMILY_MEDIA_BACKUP_DIR;
assert.ok(dir?.startsWith('/private/tmp/'));
const raw = execFileSync(process.env.QA_SUPABASE_CLI, ['projects','api-keys','--project-ref',ref,'--output','json'], {encoding:'utf8',stdio:['ignore','pipe','pipe']});
const key = JSON.parse(raw.slice(raw.indexOf('['))).find(k=>k.name==='service_role').api_key;
const base = 'https://' + ref + '.supabase.co';
const headers = {apikey:key,Authorization:'Bearer '+key};
async function request(path, init={}) {
  const result = await fetch(base+path,{...init, headers:{...headers,...init.headers}});
  if (!result.ok) throw Error('TEST request failed ('+result.status+') '+path.split('?')[0]);
  return result;
}
async function json(path,init) {return (await request(path,init)).json();}
const encode = path => path.split('/').map(encodeURIComponent).join('/');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(dir,{recursive:true,mode:0o700});
const journal = join(dir,'journal.json');
let entries;
try { entries=JSON.parse(await readFile(journal,'utf8')); }
catch(e) {
  if(e.code!=='ENOENT')throw e;
  const stories=await json('/rest/v1/family_free_story_media?select=id,story_id,storage_bucket,storage_path');
  const timeline=await json('/rest/v1/family_timeline_photos?ready=eq.true&select=id,person_id,fact_id,storage_path');
  assert.ok(stories.length<1000 && timeline.length<1000,'paginate inventory');
  entries=[...stories,...timeline].map(({storage_bucket,storage_path,...record})=>{
    const parts=storage_path.split('/');
    const name=parts.pop();
    parts.push(randomUUID()+(name.includes('.')?name.slice(name.lastIndexOf('.')):''));
    return {record,bucket:storage_bucket??'family-timeline-photos',old:storage_path,next:parts.join('/')};
  });
  assert.equal(new Set(entries.map(e=>e.bucket+'/'+e.old)).size,entries.length);
  await writeFile(journal,JSON.stringify(entries),{flag:'wx',mode:0o600});
}
async function save(){await writeFile(journal+'.tmp',JSON.stringify(entries),{mode:0o600});await rename(journal+'.tmp',journal);}
for(const e of entries){
  const path='/storage/v1/object/'+encode(e.bucket+'/'+e.old);
  if (!e.hash) {
    const bytes=Buffer.from(await (await request(path)).arrayBuffer());
    await writeFile(join(dir,e.record.id+'.bytes'),bytes,{mode:0o600});
    e.hash=sha(bytes);
    const sig=await json('/storage/v1/object/sign/'+encode(e.bucket+'/'+e.old),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expiresIn:86400})});
    e.legacy=base+'/storage/v1'+sig.signedURL;
    assert.equal(sha(Buffer.from(await (await fetch(e.legacy)).arrayBuffer())),e.hash);
    await save();
  }
  assert.equal(sha(await readFile(join(dir,e.record.id+'.bytes'))),e.hash);
  const dest='/storage/v1/object/'+encode(e.bucket+'/'+e.next);
  if (!e.staged) {
    const existing=await fetch(base+dest,{headers});
    if(!existing.ok) {
      await json('/storage/v1/object/copy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({bucketId:e.bucket,sourceKey:e.old,destinationKey:e.next})});
    }
    assert.equal(sha(Buffer.from(await (await request(dest)).arrayBuffer())),e.hash);
    e.staged=true;await save();
  }
}
console.log('Verified backups and staged copies:',entries.length);

if(process.argv.includes('--retire-verified-originals')){
  for(const e of entries){
    const timeline=e.bucket==='family-timeline-photos';
    const table=timeline?'family_timeline_photos':'family_free_story_media';
    const rows=await json('/rest/v1/'+table+'?select=*&id=eq.'+e.record.id);
    assert.equal(rows.length,1);
    for(const [field,value] of Object.entries(e.record))assert.equal(rows[0][field],value);
    assert.equal(rows[0].storage_path,e.next);
    if(!timeline)assert.equal(rows[0].storage_bucket,e.bucket);
    assert.equal(sha(Buffer.from(await (await request('/storage/v1/object/'+encode(e.bucket+'/'+e.next))).arrayBuffer())),e.hash);
    assert.equal(sha(await readFile(join(dir,e.record.id+'.bytes'))),e.hash);
  }
  for(const e of entries){
    if(e.retired)continue;
    await request('/storage/v1/object/'+encode(e.bucket),{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[e.old]})});
    e.retired=true;await save();
  }
  for(let attempt=0;attempt<12;attempt++){
    const results=await Promise.all(entries.map(async e=>{
      const response=await fetch(e.legacy);
      return [response.status, sha(Buffer.from(await response.arrayBuffer()))===e.hash];
    }));
    const denied=results.filter(([status,same])=>[400,403,404,410].includes(status)&&!same).length;
    console.log('Previously issued exact URLs denied:',denied,'/',entries.length);
    if(denied===entries.length)break;
    if(attempt===11)throw Error('CDN invalidation incomplete');
    await new Promise(resolve=>setTimeout(resolve,10000));
  }
}
