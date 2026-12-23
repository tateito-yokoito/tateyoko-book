import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createPublicFamilyDemo, publicDemoClient as client, publicDemoUser, resetPublicDemo,
  publicDemoRecordShelf } from '../../src/lib/familyPlacePublicDemo.js';
import { extendedPublicFamilyDemoTree, publicFamilyDemoTree } from '../../src/lib/familyTreeDemoData.js';
import { addFamilyPlacePerson, familyPlacePeople, familyPlaceRelations, personNameParts,
  uploadFamilyPlacePortrait, downloadFamilyPlacePortrait,
  saveFamilyPlaceRelation, confirmFamilyPlaceParentage, saveFamilyPlaceSharedParents, updateFamilyPlaceSpouseEndReason,
  updateFamilyPlacePerson, familyPlaceTimeline, saveFamilyPlaceFact, getOrCreateFamilyPlaceStory,
  saveFamilyPlaceStory, familyPlaceStories, addFamilyPlaceMedia, familyPlaceMedia,
  revokeFamilyPlaceMediaUrls } from '../../src/lib/familyPlaceData.js';
import { familyTimelinePhotos, familyTimelinePhotoUsage, saveFamilyTimelinePhoto,
  downloadFamilyTimelinePhoto, editFamilyTimelinePhotoCaption, removeFamilyTimelinePhoto } from '../../src/lib/familyTimelinePhotos.js';

globalThis.crypto ||= webcrypto;
const values = new Map();
globalThis.sessionStorage = {
  getItem:key => values.get(key) ?? null,
  setItem:(key,value) => values.set(key,value),
};
globalThis.FileReader = class {
  readAsDataURL(file) {
    file.arrayBuffer().then(bytes => {
      this.result = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload();
    }).catch(error => { this.error = error; this.onerror(); });
  }
};

test('a returning public demo receives the extended tree while keeping local edits', async () => {
  const key = 'tateyoko.public-family-demo.v2';
  const old = publicFamilyDemoTree();
  old.people[0].notes = '保存済みの紹介';
  old.people.push({id:'local-person',family_id:'demo-family',display_name:'ブラウザで追加した人'});
  old.relations = old.relations.filter(row => row.id !== 'r3');
  const story = {id:'local-story',person_id:'self',body:'保存済みの語り'};
  values.set(key,JSON.stringify({ ...old, stories:[story] }));
  const publicPeople = await familyPlacePeople(client,'demo-family');
  assert.equal(publicPeople.length,41);
  assert.equal(publicPeople.find(item => item.id === 'self').notes,'保存済みの紹介');
  assert.ok(publicPeople.some(item => item.id === 'edo' && item.birth_year === 1789));
  assert.ok(publicPeople.some(item => item.id === 'local-person'));
  const relations = await familyPlaceRelations(client,'demo-family');
  assert.ok(!relations.some(row => row.id === 'r3'));
  assert.ok(relations.some(row => row.person_a_id === 'edo' && row.person_b_id === 'edo-next'));
  assert.deepEqual(JSON.parse(values.get(key)).stories,[story]);
});

test('editing a profile in the extended tree preview only updates its own demo data', async () => {
  resetPublicDemo();
  const storageKey = 'family-tree-preview-test';
  const preview = createPublicFamilyDemo(extendedPublicFamilyDemoTree,storageKey);
  assert.equal((await familyPlacePeople(preview.client,'demo-family')).length,40);
  const { error } = await preview.client.from('persons').update({ notes:'プレビュー内の編集内容' }).eq('id','mother');
  assert.ifError(error);
  const reloaded = createPublicFamilyDemo(extendedPublicFamilyDemoTree,storageKey);
  assert.equal((await familyPlacePeople(reloaded.client,'demo-family')).find(item => item.id === 'mother').notes,
    'プレビュー内の編集内容');
  const original = await familyPlacePeople(client,'demo-family');
  assert.equal(original.length,40);
  assert.equal(original.find(item => item.id === 'mother').notes,null);
});

test('mixed timeline attachments and a new event keep the same IDs on retry', async () => {
  resetPublicDemo();
  const [person] = await familyPlacePeople(client,'demo-family');
  const birthFact = { fact_type:'birth', label:'誕生', event_year:'1981', detail:'' };
  birthFact.draft_id = crypto.randomUUID();
  const factId = await saveFamilyPlaceFact(client, publicDemoUser.id, person, birthFact);
  birthFact.id = await saveFamilyPlaceFact(client, publicDemoUser.id, person, birthFact);
  assert.equal(birthFact.id,factId);
  assert.equal((await client.from('family_person_profile_facts').select().eq('person_id',person.id)).data.length,1);
  const file = new File([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),'fictional-photo'],'birth.png',{ type:'image/png' });
  const draft = { id:crypto.randomUUID(), file, caption:'母子手帳の出生記録' };
  const saved = await saveFamilyTimelinePhoto(client, publicDemoUser.id, person, birthFact, draft);
  await saveFamilyTimelinePhoto(client, publicDemoUser.id, person, birthFact, draft);
  const clip = new File([Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3),'fictional-video'],'birth.webm',{ type:'video/webm' });
  const video = await saveFamilyTimelinePhoto(client, publicDemoUser.id, person, birthFact,
    {id:crypto.randomUUID(),file:clip,caption:'動画'});
  assert.equal(video.asset_type,'video');
  const photos = await familyTimelinePhotos(client, person.id);
  assert.equal(photos.length,2);
  const blob = await downloadFamilyTimelinePhoto(client, saved.id);
  assert.equal(blob.type, file.type);
  assert.equal(await blob.text(), await file.text());
  const [birth] = familyPlaceTimeline({ ...person, birth_time:'00:00:00' }, [birthFact], photos);
  assert.equal(birth.time,'00:00');
  assert.deepEqual(birth.mergedFactIds,[photos[0].fact_id]);
  assert.deepEqual(await familyTimelinePhotoUsage(client,'demo-family'),{ count:1,videos:1,bytes:file.size+clip.size });
  await editFamilyTimelinePhotoCaption(client, saved.id, '1ページ目');
  assert.equal((await familyTimelinePhotos(client,person.id)).find(item=>item.id===saved.id).caption,'1ページ目');
  await removeFamilyTimelinePhoto(client,saved);
  assert.deepEqual(await familyTimelinePhotoUsage(client,'demo-family'),{ count:0,videos:1,bytes:clip.size });
});

test('public demo uses the production person and relation operations with local state', async () => {
  resetPublicDemo();
  assert.equal(publicDemoUser.id,'demo-user');
  assert.equal((await familyPlacePeople(client,'demo-family')).length,40);
  const id = await addFamilyPlacePerson(client,'demo-family',{
    family_name:'架空',given_name:'結',family_name_kana:'',given_name_kana:'',
    birth_year:'',birth_month:'',birth_day:'',gender:'',
  },false,'self','child');
  assert.equal((await familyPlacePeople(client,'demo-family')).find(p => p.id === id)?.display_name,'架空 結');
  assert.equal((await familyPlaceRelations(client,'demo-family')).filter(r => r.person_b_id === id).length,1);
  await updateFamilyPlacePerson(client,id,{
    family_name:'架空',given_name:'ゆい',family_name_kana:'',given_name_kana:'',
    birth_year:'2018',birth_month:'',birth_day:'',death_year:'',
    maiden_name:'',maiden_name_kana:'',notes:'',gender:'female',
  });
  assert.equal((await familyPlacePeople(client,'demo-family')).find(p => p.id === id)?.birth_year,2018);
  await assert.rejects(() => saveFamilyPlaceRelation(client,'demo-family',id,'self','child'),/循環/);
  await assert.rejects(() => saveFamilyPlaceRelation(client,'demo-family','self',id,'child'),/登録済み/);
  await saveFamilyPlaceRelation(client,'demo-family','spouse',id,'child');
  assert.equal((await familyPlaceRelations(client,'demo-family')).filter(r => r.person_b_id === id).length,2);
  assert.equal((await client.functions.invoke('transcribe-audio')).error.message,
    'この機能は公開デモでは利用できません');

  const person = (await familyPlacePeople(client,'demo-family')).find(item => item.id === 'self');
  const question = { id:'TY_TRIAL_CHILDHOOD01', slot:1, text:'幼い頃、どんなところに住んでいましたか？' };
  const story = await getOrCreateFamilyPlaceStory(client,'demo-user',person,question,'family');
  const saved = await saveFamilyPlaceStory(client,story,{
    body:'小さな町で育ちました。',transcript_raw:'',transcript_readable:'',transcript_essay:'',
  });
  assert.equal((await familyPlaceStories(client,'self'))[0].body,'小さな町で育ちました。');
  const photo = new File([Uint8Array.of(0xff, 0xd8, 0xff),'fictional-photo'],'demo.jpg',{type:'image/jpeg'});
  await addFamilyPlaceMedia(client,'demo-user',saved.id,photo,'photo');
  const media = await familyPlaceMedia(client,saved.id);
  assert.equal(media.length,1);
  assert.equal(media[0].asset_type,'photo');
  revokeFamilyPlaceMediaUrls(media);
  const shelf = publicDemoRecordShelf('self');
  await shelf.save([{id:'local-record',kind:'photo',file:photo,personIds:['self']}]);
  assert.equal((await shelf.load()).length,1);
  resetPublicDemo();
  assert.equal((await familyPlaceStories(client,'self')).length,0);
  assert.equal((await shelf.load()).length,0);
});

test('legacy demo memories move to the shared record shelf and keep their file, date and caption', async () => {
  const key = 'test.record-shelf';
  const photoUrl = `data:image/jpeg;base64,${Buffer.from('original image').toString('base64')}`;
  const previous = { ...publicFamilyDemoTree(), memories:[{ id:'old-photo',person_id:'self',
    photo_url:photoUrl,title:'庭の思い出',comment:'春の一日',event_date:'2020-04-01',created_at:'2020-04-01T12:00:00Z' }] };
  values.set(key,JSON.stringify(previous));

  const demo = createPublicFamilyDemo(publicFamilyDemoTree,key);
  const shelf = demo.recordShelf('self');
  const [original] = await shelf.load();
  assert.deepEqual([original.title,original.memo,original.year,original.month,original.day],
    ['庭の思い出','春の一日',2020,4,1]);
  assert.equal(await (await shelf.loadMedia(original)).text(),'original image');
  assert.deepEqual(await demo.recordShelf('spouse').load(),[]);

  const corrected = new File(['corrected image'],'crop.jpg',{type:'image/jpeg'});
  const video = new File(['demo video'],'video.mp4',{type:'video/mp4'});
  await shelf.save([{...original,adjustedFile:corrected,personIds:['self','spouse']},
    {id:'new-video',kind:'video',file:video,createdAt:'2020-04-02T00:00:00Z',personIds:['self']}]);

  const reloaded = createPublicFamilyDemo(publicFamilyDemoTree,key);
  const [shared] = await reloaded.recordShelf('spouse').load();
  const again = reloaded.recordShelf('self');
  assert.equal(await (await again.loadMedia(shared)).text(),'corrected image');
  assert.equal(await (await again.loadOriginal(shared)).text(),'original image');
  assert.equal((await again.loadMedia({id:'new-video'})).type,'video/mp4');
  await again.remove(shared.id);
  assert.deepEqual(await reloaded.recordShelf('spouse').load(),[]);
  assert.deepEqual((await createPublicFamilyDemo(publicFamilyDemoTree,key).recordShelf('self').load())
    .map(record=>record.id),['new-video']);
});

test('a new relative can be saved with a portrait before any name or dates', async () => {
  const preview = createPublicFamilyDemo(extendedPublicFamilyDemoTree,'test.unnamed-relative');
  const client = preview.client;
  const draft = { family_name:'',given_name:'' };
  const id = await addFamilyPlacePerson(client,'demo-family',draft,false,'self','child');
  const reload = async () => (await familyPlacePeople(
    createPublicFamilyDemo(extendedPublicFamilyDemoTree,'test.unnamed-relative').client,'demo-family'
  )).find(person => person.id === id);
  assert.deepEqual(personNameParts(await reload()),draft);
  assert.equal((await reload()).display_name,'名前未登録');
  assert.ok((await familyPlaceRelations(client,'demo-family')).some(row =>
    row.person_a_id === 'self' && row.person_b_id === id && row.relation_type === 'parent_child'));

  const photo = new File([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),'synthetic portrait'],'portrait.png',{ type:'image/png' });
  const path = await uploadFamilyPlacePortrait(client,publicDemoUser.id,id,photo);
  await updateFamilyPlacePerson(client,id,null,path);
  const partial = { ...draft, given_name_kana:'はる', birth_month:4, birth_day:28, notes:'人物紹介' };
  await updateFamilyPlacePerson(client,id,partial,undefined,undefined,draft);
  const person = await reload();
  assert.deepEqual(personNameParts(person),draft);
  assert.equal(person.portrait_storage_path,path);
  assert.equal(await (await downloadFamilyPlacePortrait(client,path)).text(),await photo.text());
  assert.deepEqual([person.birth_year,person.birth_month,person.birth_day],[null,4,28]);
  assert.equal(person.given_name_kana,'はる');
  assert.equal(person.notes,'人物紹介');

  const named = { ...partial, given_name:'はる' };
  await updateFamilyPlacePerson(client,id,named,undefined,undefined,partial);
  assert.equal((await reload()).display_name,'はる');
  await updateFamilyPlacePerson(client,id,partial,undefined,undefined,named);
  assert.deepEqual(personNameParts(await reload()),draft);
  assert.equal((await reload()).portrait_storage_path,path);
});

test('siblings use only their selected parent links and a repeated save adds no duplicate', async () => {
  resetPublicDemo();
  const fields = { family_name:'紡木', given_name:'検証' };
  const full = await addFamilyPlacePerson(client,'demo-family',fields,false,'father','child');
  await saveFamilyPlaceSharedParents(client,'demo-family',full,['mother']);
  await saveFamilyPlaceSharedParents(client,'demo-family',full,['father','mother']);
  const half = await addFamilyPlacePerson(client,'demo-family',fields,false,'mother','child');
  const relations = await familyPlaceRelations(client,'demo-family');
  const parents = id => relations.filter(row => row.relation_type === 'parent_child' && row.person_b_id === id)
    .map(row => row.person_a_id).sort();
  assert.deepEqual(parents(full), ['father','mother']);
  assert.deepEqual(parents(half), ['mother']);
});

test('spouse end reasons belong to each pair and can be edited after registration', async () => {
  resetPublicDemo();
  const family = 'demo-family';
  const fields = { family_name:'紡木', given_name:'検証' };
  const added = await addFamilyPlacePerson(client,family,fields,false,'self','spouse','widowed');
  const pair = rows => rows.find(row => row.relation_type === 'spouse'
    && [row.person_a_id,row.person_b_id].includes(added));
  let relations = await familyPlaceRelations(client,family);
  assert.equal(pair(relations).spouse_end_reason,'widowed');
  assert.equal(relations.find(row => row.id === 'r4').spouse_end_reason,undefined);
  await updateFamilyPlaceSpouseEndReason(client,family,'self',added,'divorced');
  relations = await familyPlaceRelations(client,family);
  assert.equal(pair(relations).spouse_end_reason,'divorced');
  await saveFamilyPlaceRelation(client,family,'self',added,'spouse',pair(relations).id);
  assert.equal(pair(await familyPlaceRelations(client,family)).spouse_end_reason,null);
  await assert.rejects(() => addFamilyPlacePerson(client,family,fields,false,'self','spouse','invalid'),/配偶者/);
  assert.equal((await familyPlacePeople(client,family)).length,41);
});

test('demo confirms an additional parent and retains the adopted relationship', async () => {
  const familyId = 'demo-family';
  const client = createPublicFamilyDemo(publicFamilyDemoTree,'test.parentage').client;
  const add = (given_name,gender) => addFamilyPlacePerson(client,familyId,
    {family_name:'確認',given_name,gender},false);
  const child = await add('子','male'), first = await add('父','male'), second = await add('母','female');
  const extra = await add('養親','male');
  const fatherLink = await saveFamilyPlaceRelation(client,familyId,child,first,'father');
  const motherLink = await saveFamilyPlaceRelation(client,familyId,child,second,'mother');
  const extraLink = await saveFamilyPlaceRelation(client,familyId,child,extra,'parent');
  const relation = async id => (await familyPlaceRelations(client,familyId)).find(row=>row.id===id);
  assert.equal((await relation(fatherLink)).parentage_kind ?? null,null);
  assert.equal((await relation(motherLink)).parentage_kind ?? null,null);
  assert.equal((await relation(extraLink)).parentage_kind,'unconfirmed');
  await confirmFamilyPlaceParentage(client,familyId,extraLink,'adoptive');
  assert.equal((await relation(extraLink)).parentage_kind,'adoptive');
});

import {unionDraft,unionMark} from '../../src/lib/treeUnion.js';
test('partnership order follows each person on create and reversed edit',async()=>{
  resetPublicDemo();
  const family='demo-family';
  const value={kind:'partnership',end:'separated',anchor:2,other:1};
  const added=await addFamilyPlacePerson(client,family,{family_name:'青葉',given_name:'春子'},false,'self','spouse',value);
  const read=async()=> (await familyPlaceRelations(client,family)).find(row=>row.relation_type==='spouse'&&[row.person_a_id,row.person_b_id].includes(added));
  const row=await read();
  assert.deepEqual(unionDraft(row,'self'),value);
  assert.equal(unionMark(row,added).label,'1｜2');
  assert.equal(unionMark(row,added).slash,true);
  const next={kind:'marriage',end:'widowed',anchor:1,other:3};
  await updateFamilyPlaceSpouseEndReason(client,family,added,'self',next);
  assert.deepEqual(unionDraft(await read(),added),next);
  assert.equal(unionMark(await read(),'self').label,'死別 3｜1');
  assert.deepEqual(unionMark(await read(),added,false),{kind:'neutral',label:'',slash:false});
});
