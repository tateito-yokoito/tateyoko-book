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
const tree=await rpc('ensure_family_group_home',a.jwt,{input_family_name:'権限検証・架空家族'});
assert.equal((await rpc('list_family_sharing_groups',a.jwt,{input_family:tree})).length,1);
assert.equal(await rpc('ensure_family_group_home',a.jwt,{input_family_name:null}),tree);
const group=await rpc('create_family_sharing_group',a.jwt,{input_family:tree,input_name:'父方の親族'});
assert.equal((await rpc('list_family_sharing_groups',b.jwt,{input_family:tree})).length,0);
assert.ok((await api('/rest/v1/rpc/manage_family_sharing_group',b.jwt,{input_group:group,input_action:'rename',input_name:'不可'})).status>=400);
assert.ok((await api('/rest/v1/rpc/manage_family_sharing_group',a.jwt,{input_group:group,input_action:'remove',input_user:a.id})).status>=400);
await rpc('manage_family_sharing_group',a.jwt,{input_group:group,input_action:'rename',input_name:'我が実家'});
console.log('PASS independent JWTs, first group idempotent, group creation, rename, outsider exclusion, last admin protected');
const personId=await rpc('create_family_place_person',a.jwt,{input_family_id:tree,input_display_name:'架空の人物',input_is_self:true});
assert.equal((await api('/rest/v1/family_person_private_notes',a.jwt,{person_id:personId,body:'テストメモ'})).status,201);
assert.equal((await api('/rest/v1/family_person_private_notes?person_id=eq.'+personId,b.jwt)).data.length,0);
assert.equal((await api('/rest/v1/family_person_private_notes?person_id=eq.'+personId,a.jwt)).data.length,1);
console.log('PASS note author reads own note, other authenticated account sees zero rows');

const early=await api('/rest/v1/family_place_early_access',admin,{user_id:a.id});
assert.equal(early.status,201,early.data?.message || 'fixture early access');
const cousin=await rpc('create_family_place_person',a.jwt,{input_family_id:tree,input_display_name:'架空のいとこ',input_is_self:false});
const invite=await rpc('issue_family_invitation',a.jwt,{input_person:cousin,input_include_family:true,input_books:[],input_email:b.email});
await rpc('accept_family_invitation',b.jwt,{input_token:invite.token,input_consent:true});
assert.ok((await rpc('read_family_tree_people',b.jwt,{input_family:tree})).some(p=>p.id===personId && !('birth_month' in p)));
assert.equal((await api('/rest/v1/family_person_private_notes?person_id=eq.'+personId,b.jwt)).data.length,0);
const grpInvite=await rpc('issue_family_group_invitation',a.jwt,{input_person:cousin,input_include_family:false,input_books:[],input_email:null,input_line:false,input_groups:[group]});
assert.deepEqual((await rpc('preview_family_group_invitation',b.jwt,{input_token:grpInvite.token})).groups,['我が実家']);
await rpc('accept_family_invitation',b.jwt,{input_token:grpInvite.token,input_consent:true});
assert.equal((await rpc('list_family_sharing_groups',b.jwt,{input_family:tree})).length,1);
const seed=await api('/rest/v1/persons?id=eq.'+personId,a.jwt,{birth_year:1970},'PATCH');
assert.ok(seed.status<300,seed.data?.message);
const request=await rpc('request_family_profile_change',b.jwt,{input_person:personId,input_field:'birth_year',input_before:1970,input_after:1971,input_reason:'架空記録での確認'});
assert.ok((await api('/rest/v1/rpc/decide_family_profile_change',b.jwt,{input_request:request,input_approve:true})).status>=400);
assert.equal(await rpc('decide_family_profile_change',a.jwt,{input_request:request,input_approve:false}),'denied');
const request2=await rpc('request_family_profile_change',b.jwt,{input_person:personId,input_field:'birth_year',input_before:1970,input_after:1972,input_reason:'再申請の確認'});
assert.equal(await rpc('decide_family_profile_change',a.jwt,{input_request:request2,input_approve:true}),'applied');
assert.equal((await rpc('read_family_tree_people',b.jwt,{input_family:tree})).find(p=>p.id===personId).birth_year,1972);
assert.equal(await rpc('decide_family_profile_change',a.jwt,{input_request:request2,input_approve:true}),'applied');
const story=await api('/rest/v1/family_free_stories',a.jwt,{family_id:tree,person_id:personId,question_slot:1,question_key:'scope-test',question_text:'架空の問い',body:'架空の回答',visibility:'family',created_by:a.id});
assert.equal(story.status,201,story.data?.message);
const storyPath='/rest/v1/family_free_stories?person_id=eq.'+personId;
const storyId=(await api(storyPath,a.jwt)).data[0].id;
assert.equal((await api(storyPath,b.jwt)).data.length,0);
const files = [];
for (const [assetType, mime, ext] of [['photo','image/png','png'], ['audio','audio/webm','webm']]) {
  const path = [a.id, storyId, randomUUID()+'.'+ext].join('/');
  const bucket = assetType==='photo' ? 'photos' : 'audio';
  const url = base+'/storage/v1/object/'+bucket+'/'+path;
  const payload = assetType==='photo'
    ? Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6IEsAAAAASUVORK5CYII=', 'base64')
    : Buffer.from([0x1a,0x45,0xdf,0xa3]);
  const upload = await fetch(url,{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+a.jwt,'Content-Type':mime,'Cache-Control':'max-age=0'},body:payload});
  assert.ok(upload.ok, 'fixture upload '+assetType+' '+upload.status);
  const linked = await api('/rest/v1/family_free_story_media',a.jwt,{story_id:storyId,asset_type:assetType,storage_bucket:bucket,storage_path:path,uploaded_by:a.id},'POST','return=representation');
  assert.equal(linked.status,201,linked.data?.message);
  files.push({url,payload,id:linked.data[0].id});
}
async function checkStoryFiles(viewer, visible) {
  const metadata=await api('/rest/v1/family_free_story_media?story_id=eq.'+storyId,viewer.jwt);
  assert.equal(metadata.status,200);
  assert.equal(metadata.data.length,visible ? files.length : 0);
  for(const {url,payload,id} of files) {
    const mediated=await fetch(base+'/functions/v1/read-family-story-attachment',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+viewer.jwt,'Content-Type':'application/json'},body:JSON.stringify({id})});
    assert.equal(mediated.status,visible ? 200 : 404,'checked delivery');
    if(visible) assert.deepEqual(Buffer.from(await mediated.arrayBuffer()),payload);
    const download=await fetch(url,{headers:{apikey:anon,Authorization:'Bearer '+viewer.jwt}});
    if (viewer.id===a.id && visible) {
      assert.equal(download.status,200);
      assert.deepEqual(Buffer.from(await download.arrayBuffer()),payload);
    } else {
      assert.ok([400,403,404].includes(download.status),'private attachment returned '+download.status+' (cache='+download.headers.get('cf-cache-status')+', age='+download.headers.get('age')+', control='+download.headers.get('cache-control')+')');
    }
  }
}
await checkStoryFiles(a,true);
await checkStoryFiles(b,false);
await rpc('set_family_record_audience',a.jwt,{input_kind:'story',input_record:storyId,input_scope:'group',input_group:group});
assert.equal((await api(storyPath,b.jwt)).data.length,1);
assert.equal((await rpc('family_story_audience',b.jwt,{input_story:storyId})).groups[0].name,'我が実家');
await checkStoryFiles(b,true);
await rpc('manage_family_sharing_group',b.jwt,{input_group:group,input_action:'remove',input_user:b.id});
assert.equal((await rpc('list_family_sharing_groups',b.jwt,{input_family:tree})).length,0);
console.log('PASS tree-only invitation, redacted profile, group-only invitation, approval, rejection, reentry, leave');

assert.equal((await api(storyPath,b.jwt)).data.length,0);
assert.equal(await rpc('family_story_audience',b.jwt,{input_story:storyId}),null);
await checkStoryFiles(b,false);
console.log('PASS Storage photo/audio bytes, metadata, group grant and withdrawal');
console.log('PASS group audience label, unknown destination private, removal revokes body and metadata');

const newChild=await rpc('contribute_family_relative',b.jwt,{input_family:tree,input_anchor:cousin,input_relation:'child',input_family_name:'',input_given_name:''});
await rpc('fill_family_basic_field',b.jwt,{input_person:newChild,input_field:'given_name',input_value:'架空の子'});
assert.ok((await api('/rest/v1/rpc/fill_family_basic_field',a.jwt,{input_person:newChild,input_field:'given_name',input_value:'上書き'})).status>=400);
const thirdRequest=await rpc('request_family_profile_change',a.jwt,{input_person:newChild,input_field:'given_name',input_before:'架空の子',input_after:'架空の子ども',input_reason:'表記の確認'});
assert.equal(await rpc('decide_family_profile_change',b.jwt,{input_request:thirdRequest,input_approve:true}),'applied');
const stale=await rpc('request_family_profile_change',b.jwt,{input_person:personId,input_field:'birth_year',input_before:1972,input_after:1974,input_reason:'並行編集の確認'});
for (const year of [1973,1972]) assert.ok((await api('/rest/v1/persons?id=eq.'+personId,a.jwt,{birth_year:year},'PATCH')).status<300);
assert.equal(await rpc('decide_family_profile_change',a.jwt,{input_request:stale,input_approve:true}),'stale');
console.log('PASS tree-only relative addition, missing field fill, contributor approval, stale request after change and revert');

const proposer=await user();
const other=await rpc('create_family_place_person',a.jwt,{input_family_id:tree,input_display_name:'架空の申請者',input_is_self:false});
const treeInvite=await rpc('issue_family_invitation',a.jwt,{input_person:other,input_include_family:true,input_books:[],input_email:proposer.email});
await rpc('accept_family_invitation',proposer.jwt,{input_token:treeInvite.token,input_consent:true});
const relation=await api('/rest/v1/family_person_relations',a.jwt,{family_id:tree,person_a_id:personId,person_b_id:cousin,relation_type:'parent_child'},'POST','return=representation');
assert.equal(relation.status,201,relation.data?.message);
const relationId=relation.data[0].id;
const archive=await rpc('request_family_relation_archive',proposer.jwt,{input_relation:relationId,input_reason:'架空の関係だけを解除'});
const vote=(actor)=>rpc('decide_family_profile_change',actor.jwt,{input_request:archive,input_approve:true});
assert.equal(await vote(a),'pending');
assert.equal(await vote(a),'pending');
assert.equal((await rpc('family_profile_change',proposer.jwt,{input_request:archive})).approvals,1);
assert.equal(await vote(b),'applied');
assert.equal((await api('/rest/v1/family_person_relations?id=eq.'+relationId,a.jwt)).data.length,0);
const retained=await api('/rest/v1/family_person_relations?select=archived_at&id=eq.'+relationId,admin);
assert.ok(retained.data[0].archived_at);
console.log('PASS relationship archive requires distinct admin and subject, retains original row');

const child=name=>rpc('contribute_family_relative',b.jwt,{input_family:tree,input_anchor:cousin,input_relation:'child',input_family_name:'',input_given_name:name});
for(const action of ['archive','merge','deny']){
 const source=await child('対象'+action), target=action==='merge'?await child('統合先'):null;
 const request=await rpc('request_family_person_disposition',proposer.jwt,{input_person:source,input_target:target,input_reason:'隔離検証'});
 const vote=(actor,yes)=>rpc('decide_family_profile_change',actor.jwt,{input_request:request,input_approve:yes});
 assert.equal(await vote(a,true),'pending');
 assert.equal(await vote(a,true),'pending');
 assert.equal(await vote(b,action!=='deny'),action==='deny'?'denied':'applied');
 const rows=await rpc('read_family_tree_people',proposer.jwt,{input_family:tree});
 assert.equal(rows.some(p=>p.id===source),action==='deny');
 if(target) assert.ok(rows.some(p=>p.id===target));
 assert.equal((await api('/rest/v1/persons?select=id&id=eq.'+source,admin)).data.length,1);
 console.log('PASS '+action+' separate voters and retained original row');
}
