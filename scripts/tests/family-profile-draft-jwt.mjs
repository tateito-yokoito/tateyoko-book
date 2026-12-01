import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const ref='zpswxefgfabzvxdbtyvq',base='https://'+ref+'.supabase.co';
const cli=process.env.QA_SUPABASE_CLI;
assert.ok(cli && process.env.QA_RELEASE_TEST_REF===ref,'Select the isolated TEST project before creating fixtures');
const raw=execFileSync(cli,['projects','api-keys','--project-ref',ref,'--output','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const keys=JSON.parse(raw.slice(raw.indexOf('[')));
const admin=keys.find(k=>k.name==='service_role').api_key;
const anon=keys.find(k=>k.name==='anon').api_key;
async function api(path,token,body,method=body===undefined?'GET':'POST',prefer) {
 const r=await fetch(base+path,{method,headers:{apikey:token===admin?admin:anon,Authorization:'Bearer '+token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
async function rpc(name,token,args) {
 const r=await api('/rest/v1/rpc/'+name,token,args); if(r.status>=300) throw Error(name+':'+r.status+' '+r.data?.message);return r.data;
}
async function user() {
 const email='family-scope-'+randomUUID()+'@example.invalid',password=randomUUID()+randomUUID();
 const r=await api('/auth/v1/admin/users',admin,{email,password,email_confirm:true});
 assert.equal(r.status,200);
 const login=await api('/auth/v1/token?grant_type=password',anon,{email,password});
 assert.equal(login.status,200);return {email,id:r.data.id,jwt:login.data.access_token};
}
const a=await user(), b=await user();
const tree=await rpc('ensure_family_group_home',a.jwt,{input_family_name:'編集テスト'});
for(const u of [a,b])await api('/rest/v1/family_place_early_access',admin,{user_id:u.id});
const p=await rpc('create_family_place_person',a.jwt,{input_family_id:tree,input_display_name:'テスト本人',input_is_self:true});
const other=await rpc('create_family_place_person',a.jwt,{input_family_id:tree,input_display_name:'いとこ',input_is_self:false});
const invite=await rpc('issue_family_group_invitation',a.jwt,{input_person:other,input_include_family:true,input_books:[],input_email:b.email,input_line:false,input_groups:[await rpc('create_family_sharing_group',a.jwt,{input_family:tree,input_name:'招待先'})]});
await rpc('accept_family_invitation',b.jwt,{input_token:invite.token,input_consent:true});
const read=u=>rpc('family_profile_editor',u.jwt,{input_person:p});
const write=(u,s,patch)=>rpc('write_family_profile_draft',u.jwt,{input_person:p,input_base:s.base,input_revision:s.draft?.revision??null,input_patch:patch});
const commit=(u,rev)=>rpc('commit_family_profile_draft',u.jwt,{input_person:p,input_revision:rev});
const before=await read(a);
const rev=await write(a,before,{birth_year:1980,notes:'非公開下書き'});
assert.equal((await read(b)).draft,null);assert.ok(!(await read(b)).person.notes);
assert.deepEqual((await read(a)).draft.patch,{birth_year:1980,notes:'非公開下書き'});
await commit(a,rev);
const first=await read(b);assert.equal(first.person.birth_year,1980);assert.ok(!first.person.notes);
const pending=await commit(b,await write(b,first,{birth_year:1981,family_name:'家族'}));
assert.deepEqual(pending.pending,['birth_year']);assert.ok(pending.applied.includes('family_name'));assert.equal((await read(a)).person.birth_year,1980);
const stale=await write(b,await read(b),{birth_year:1982});
await commit(a,await write(a,await read(a),{notes:'変更済み'}));
await assert.rejects(commit(b,stale),/元の情報/);await write(b,await read(b),null);
assert.equal((await read(b)).draft,null);
const g=await rpc('create_family_sharing_group',a.jwt,{input_family:tree,input_name:'実家'});
await commit(a,await write(a,await read(a),{audience:{scope:'group',group:g}}));
assert.equal((await read(a)).audience.group,g);assert.ok(!(await read(b)).person.notes);
console.log('PASS isolated JWT: own draft, private details, mixed commit, pending value retained, stale rejection, discard, audience');
