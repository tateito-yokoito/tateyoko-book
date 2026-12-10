import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryBookDestination, getBookProductionPhase, isOwnBookResumeEntry, legacyFamilyBookHref, loadBookProductionProject, ownBookResumeDestination } from '../../src/lib/bookProductionEntry.js';

class Query {
  constructor(rows) { this.rows=rows; }
  select(){ return this; }
  eq(key,value){ this.rows=this.rows.filter(row=>row[key]===value); return this; }
  in(key,values){ this.rows=this.rows.filter(row=>values.includes(row[key])); return this; }
  order(){ return this; }
  limit(count){ this.rows=this.rows.slice(0,count); return this; }
  maybeSingle(){ return Promise.resolve({data:this.rows[0] || null,error:null}); }
  then(resolve,reject){ return Promise.resolve({data:this.rows,error:null}).then(resolve,reject); }
}
const own={id:'mine',subject_person_id:'self',owner_user_id:'user',status:'active',access_status:'paid',project_type:'koebook'};
const father={...own,id:'father-book',subject_person_id:'father'};
const trial={...own,id:'bare-trial',access_status:'trial'};
function client(projects, options = {}) {
  const tables={
    user_person_links:[{person_id:'self',user_id:'user',role:'self'}],
    book_projects:projects,
    voice_publications:options.publications || [],
  };
  return {
    from:table=>new Query(tables[table]),
    rpc:(_name,{input_project_id:id})=>Promise.resolve({ data:options.denied?null:{confirmed_at:options.confirmed?.[id]||null},error:options.denied?new Error('Forbidden'):null }),
  };
}

test('ordinary resume recognizes cached and fresh sign-ins, with a separate route for explicit flows',()=>{
  for(const value of ['app=1','app=1&entry=purchased'])
    assert.equal(isOwnBookResumeEntry(new URLSearchParams(value)),true);
  for(const value of ['entry=trial','entry=purchase','app=1&support_project=other','app=1&role_invite=value','app=1&checkout=success','app=1&token=resume'])
    assert.equal(isOwnBookResumeEntry(new URLSearchParams(value)),false);
});

test('a manager with an unpaid legacy placeholder and a paid family book lands in the family app',async()=>{
  assert.deepEqual(await ownBookResumeDestination(client([trial,father]),'user','father-book'),{href:'/app'});
});

test('an active own project opens without selecting the managed project listed in local storage',async()=>{
  assert.deepEqual(await ownBookResumeDestination(client([father,own]),'user','father-book'),{projectId:'mine'});
});

test('finalized and published projects return to the shelf and cannot displace a new active work',async()=>{
  const completed=client([own],{confirmed:{mine:'2026-11-30'}});
  assert.deepEqual(await ownBookResumeDestination(completed,'user','mine'),{href:'/app?person=self&tab=books'});
  const published=[{id:'published',book_project_id:'mine',status:'published'}];
  assert.equal(await getBookProductionPhase(client([own],{publications:published}),own.id),'published');
  assert.deepEqual(await ownBookResumeDestination(client([own,{...own,id:'next'}],{publications:published}),'user','mine'),{projectId:'next'});
  await assert.rejects(()=>ownBookResumeDestination(client([own],{denied:true}),'user','mine'),/Forbidden/);
});

test('legacy support, participation and bookshelf links land within the family app',()=>{
  const href = value => legacyFamilyBookHref(new URLSearchParams(value));
  assert.equal(href('app=1&support_project=father&checkout=success&session_id=cs_1&entry=purchase'),
    '/app?book_shelf_project=father&checkout=success&session_id=cs_1');
  assert.equal(href('book_participation=book'),'/app?book_shelf_project=book');
  assert.equal(href('app=1&family=1&family_project=book'),'/app?book_shelf_project=book');
  assert.equal(href('app=1&family=1'),'/app');
  assert.equal(href('library=1'),'/app?tab=books');
  assert.equal(href('family_connect=invitation&family=1'),null);
  assert.equal(href('voice=published'),null);
});

test('a supporter whose project is hidden by household RLS keeps only the authorized BOOK',async()=>{
  const calls = [];
  const role = { book_project_id:'assigned',subject_person_id:'father',project_title:'BOOK',can_build_book:true };
  const helper = {
    from:() => new Query([]),
    rpc:(name,args) => {
      calls.push({name,args});
      return Promise.resolve({data:name === 'list_supported_story_projects' ? [role] : {access_status:'paid',can_finalize_book:false}});
    },
  };
  await assert.rejects(()=>loadBookProductionProject(helper,'unassigned'),/BOOKを確認/);
  assert.equal(calls.length,1);
  const project = await loadBookProductionProject(helper,'assigned');
  assert.equal(project.subject_person_id,'father');
  assert.equal(project.family_id,undefined);
  assert.deepEqual(calls.at(-1).args,{input_book_project_id:'assigned'});
});

test('delivery links resume only the exact active own BOOK',async()=>{
  assert.deepEqual(await deliveryBookDestination(client([own,father,trial]),own.id,'user'),{projectId:own.id});
  assert.deepEqual(await deliveryBookDestination(client([own,father,trial]),father.id,'user'),{href:'/app?book_shelf_project=father-book'});
  assert.deepEqual(await deliveryBookDestination(client([trial]),trial.id,'user'),{href:'/app?person=self&tab=books'});
  assert.deepEqual(await deliveryBookDestination(client([own],{confirmed:{mine:'2026-11-30'}}),own.id,'user'),{href:'/app?person=self&tab=books'});
});
