import assert from 'node:assert/strict';
import test from 'node:test';
import { nextInChapter } from '../../src/lib/bookChapter.js';
import { nextThemeQuestion } from '../../src/lib/nextThemeQuestion.js';

test('extra question appended after the main sequence resumes at the next theme', () => {
  const questions = [
    { sequence_order: 4, theme_order: 1, status: 'answered' },
    { sequence_order: 5, theme_order: 2, status: 'pending' },
    { sequence_order: 27, theme_order: 1, question_role: 'theme_extra', status: 'answered' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 1, sequenceOrder: 5 });
});

test('a completed or skipped question is not reopened', () => {
  const questions = [
    { sequence_order: 5, theme_order: 2, status: 'answered' },
    { sequence_order: 6, theme_order: 2, status: 'skipped' },
    { sequence_order: 7, theme_order: 2, status: 'pending' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 2, sequenceOrder: 7 });
});

test('a recovered earlier theme continues after later themes already completed', () => {
  const questions = [
    { sequence_order: 5, theme_order: 1, status: 'answered' },
    { sequence_order: 8, theme_order: 2, status: 'answered' },
    { sequence_order: 9, theme_order: 2, status: 'answered' },
    { sequence_order: 11, theme_order: 3, status: 'skipped' },
    { sequence_order: 13, theme_order: 4, status: 'pending' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 4, sequenceOrder: 13 });
});

test('the chapter menu is reached before a pending question in another chapter', () => {
  const opening = [1, 2, 3].map(n => ({
    id: String(n), available: true, answered: n < 3, sequence_order: n, group: 'starting_conversation',
  }));
  const questions = [...opening, { id: '4', available: true, sequence_order: 4, theme_code: 'ty_theme_childhood' }];
  assert.equal(nextInChapter(questions, opening[1]), opening[2]);
  assert.equal(nextInChapter(questions, opening[2]), undefined);
});

test('shared progress survives a hidden answer and an appended fourth opening question', async () => {
  const {createFamilyApi}=await import('../../src/lib/familyConnection.js');
  const {familyJourney}=await import('../../src/home/familyHomeModel.js');
  const {previousInChapter}=await import('../../src/lib/bookChapter.js');
  const rows=[1,2,3,30].map((order,i)=>({id:String(order),sequence_order:order,
    available:true,group:'starting_conversation',answered:i<2,status:'answered'}));
  const client={rpc:async name=>({data:name==='family_journey' ? {questions:rows,
    answers:[],access:{paid:true,can_create:true,production_started_at:'2026-01-01'}} : {}})};
  const workspace=await createFamilyApi(client,{allowProduction:true}).workspace('book');
  assert.ok(workspace.questions.every(question=>question.answered));
  assert.ok(familyJourney(workspace).next.answered);
  assert.equal(workspace.answers.length,0);
  assert.equal(nextInChapter(workspace.questions,rows[2]).id,'30');
  assert.equal(nextInChapter(workspace.questions,rows[3]),undefined);
  assert.equal(previousInChapter(workspace.questions,rows[3]).id,'3');
});

test('resume, question counter and next follow chapter order when rows arrive out of order', async () => {
  const {familyJourney}=await import('../../src/home/familyHomeModel.js');
  const {chapterQuestions,previousInChapter}=await import('../../src/lib/bookChapter.js');
  const questions=[30,2,1,3].map(n=>({id:String(n),group:'starting_conversation',sequence_order:n,available:true,answered:n<3}));
  const journey=familyJourney({questions,access:{paid:true,can_create:true,production_started_at:'2026-01-01'}});
  assert.equal(journey.next.id,'3');
  assert.deepEqual(chapterQuestions(questions,journey.next).map(q=>q.id),['1','2','3','30']);
  const fourth=nextInChapter(questions,journey.next);
  assert.equal(fourth.id,'30');
  assert.equal(previousInChapter(questions,fourth).id,'3');
});

test('only an identified helper receives the helper badge', async () => {
  const {supportRoleLabel}=await import('../../src/lib/supportRole.js');
  assert.equal(supportRoleLabel('facilitator'),'制作管理中');
  assert.equal(supportRoleLabel('co_manager'),'共同管理中');
  assert.equal(supportRoleLabel('helper'),'お手伝い中');
  assert.equal(supportRoleLabel(undefined),'');
});

test('all saved or skipped main questions make the BOOK ready for finishing', async () => {
  const {familyJourney}=await import('../../src/home/familyHomeModel.js');
  const workspace={
    access:{paid:true,can_create:true,main_started_at:'2026-12-14'},
    questions:[
      {id:'answered',sequence_order:5,theme_code:'ty_theme_childhood',available:true,answered:true},
      {id:'skipped',sequence_order:6,theme_code:'ty_theme_childhood',available:true,skipped:true},
    ],
  };
  const finished=familyJourney(workspace);
  assert.equal(finished.next,null);
  assert.equal(finished.mainComplete,true);
  const pending={id:'pending',sequence_order:7,theme_code:'ty_theme_childhood',available:true};
  assert.equal(familyJourney({...workspace,questions:[...workspace.questions,pending]}).next.id,'pending');
  assert.equal(familyJourney({...workspace,questions:[...workspace.questions,{...pending,available:false}]}).mainComplete,false);
  assert.equal(familyJourney({...workspace,questions:[]}).mainComplete,false);
});

test('starting confirmation does not hide unfinished basic questions', async () => {
  const {familyBookReviewMode,familyJourney}=await import('../../src/home/familyHomeModel.js');
  const workspace={
    access:{paid:true,can_create:true,main_started_at:'2026-12-14'},
    confirmation:{started_at:'2026-12-14'},
    questions:[
      {id:'saved',sequence_order:5,theme_code:'ty_theme_childhood',available:true,answered:true},
      {id:'pending',sequence_order:6,theme_code:'ty_theme_school',available:false},
    ],
  };
  assert.equal(familyBookReviewMode(workspace,familyJourney(workspace)),false);
  const finished={...workspace,questions:workspace.questions.map(q=>q.id==='pending'?{...q,skipped:true}:q)};
  assert.equal(familyBookReviewMode(finished,familyJourney(finished)),true);
});

test('an archived question cannot stop the active BOOK stories from loading', async () => {
  const {createFamilyStoryAccess}=await import('../../src/lib/familyStories.js');
  const active={id:'saved',book_project_id:'book',user_question_id:'active'};
  const archived={id:'older',book_project_id:'book',user_question_id:'archived'};
  let results=[active,archived];
  let mediaRequested;
  const client={from:table=>{
    const query={
      select:()=>query,eq:()=>query,
      in:(_key,ids)=>{mediaRequested=ids;return query;},
      order:async()=>({data:table==='answers'?results:[]}),
    };
    return query;
  }};
  const api={workspace:async()=>({
    project_id:'book',role:'subject',access:{paid:true,can_create:true},
    questions:[{id:'active',sequence_order:5,available:true,answered:true}],
  })};
  const access=createFamilyStoryAccess(client,api,'book');
  const loaded=await access.list();
  assert.deepEqual(loaded.answers,[{...active,sequence_order:1}]);
  assert.deepEqual(mediaRequested,['saved']);
  results=[active,{...archived,book_project_id:'another-book'}];
  await assert.rejects(access.list(),/保存先/);
});
