import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import catalog from '../../supabase/functions/_shared/book-curriculum-20261214.json' with {type:'json'};
import { BOOK_APPENDIX, BOOK_FREE_QUESTIONS, BOOK_MAIN_THEMES, BOOK_OPENING, currentBookThemeLabel, curriculumExtraGroups, curriculumExtraOptions, curriculumRequestOptions, storyThemesFor } from '../../src/lib/bookCurriculum.js';
import { resolveBookTheme } from '../../src/lib/bookTheme.js';
import { editionFromBookWork } from '../../src/lib/bookEditionAdapter.js';
import { familyJourney } from '../../src/home/familyHomeModel.js';
import { webBookSections } from '../../src/lib/webBook.js';

test('versioned question master is complete and seeding is deterministic', () => {
  assert.equal(new Set(catalog.questions.map(q => q.id)).size, 48);
  assert.equal(BOOK_MAIN_THEMES.length, 6);
  assert.deepEqual(catalog.themes.map(t => catalog.requestPerspectives.filter(q => q.themeId === t.id).length),[0,3,3,3,3,3,3]);
  assert.deepEqual(catalog.themes.map(t => catalog.questions.filter(q => q.kind==='basic' && q.themeId===t.id).length),Array(7).fill(3));
  assert.deepEqual(catalog.themes.map(t => catalog.questions.filter(q => q.kind==='extra' && q.themeId===t.id).length),[3,3,3,3,3,9,3]);
  assert.ok(catalog.questions.every(q => q.title && q.question && q.hint.length && q.version===catalog.version));
  assert.deepEqual(BOOK_FREE_QUESTIONS.map(q=>q.title),['好きなこと、人生の楽しみ','生まれ育った場所','家族との思い出']);
  const migration = new URL('../../supabase/migrations/20261213173528_seed_book_curriculum_20261214.sql',import.meta.url);
  assert.equal(execFileSync(process.execPath,['scripts/render-book-curriculum-migration.mjs','--initial-seed'],{encoding:'utf8'}),readFileSync(migration,'utf8'));
});

test('only the full-book picker offers the appendix and excludes answered choices',()=>{
  assert.equal(curriculumExtraOptions(BOOK_OPENING.code,[]).length,0);
  assert.equal(curriculumExtraGroups([]).flatMap(group=>group.options).length,27);
  assert.equal(curriculumExtraOptions(BOOK_MAIN_THEMES[4].code,[]).length,9);
  const groups=curriculumExtraGroups([{question_id:'BOOK_20261214_OPENING_BEST_THREE',status:'answered'}]);
  assert.equal(groups[0].theme.code,BOOK_APPENDIX.code);
  assert.equal(groups[0].options.length,2);
  assert.equal(curriculumRequestOptions(BOOK_MAIN_THEMES[4].code).length,15);
  assert.equal(curriculumRequestOptions(BOOK_OPENING.code),null);
  assert.equal(curriculumRequestOptions(BOOK_APPENDIX.code),null);
  assert.equal(storyThemesFor([{id:'TY_Q01'}]).length,9);
  assert.equal(storyThemesFor([BOOK_FREE_QUESTIONS[0]]).length,6);
});

test('publication groups existing answers by chapter, with a conditional appendix',()=>{
  const questions = [
    {question_id:'BOOK_20261214_OPENING_BEST_THREE'},
    {question_id:'BOOK_20261214_FAMILY_MEMORIES'},
    {question_id:'BOOK_20261214_CHILDHOOD_HOME'},
  ];
  const answers = questions.map((_,i)=>({id:String(i),transcript_edited:['旅先の思い出','毎年、家族で出かけました','山のそばで育ちました'][i]}));
  const edition = editionFromBookWork({answers,questionForAnswer:answer=>questions[Number(answer.id)]});
  const web = webBookSections({items:questions.map((q,i)=>({questionId:q.question_id,
    themeCode:resolveBookTheme(q).themeCode,transcript:answers[i].transcript_edited}))});
  assert.deepEqual(edition.stories.map(s=>s.themeCode),web.themes.map(t=>t.code));
  assert.equal(edition.stories.at(-1).themeLabel,'私の好きなこと');
  assert.equal(edition.stories.at(-1).question,'旅先の思い出');
  assert.equal(webBookSections({items:[{questionId:questions[0].question_id,themeCode:BOOK_APPENDIX.code,transcript:''}]}).themes.length,0);
});

test('family home ends the opening after exactly three prompts and counts only basics', () => {
  const questions = catalog.questions.map((q, i) => ({
    id: String(i), question_id: q.id, sequence_order: i + 1, available: true,
    theme_code: 'ty_20261214_' + q.themeId,
  }));
  const workspace = {questions, curriculum_version: catalog.version,
    access: { paid: true, can_create: true, production_started_at: '2026-12-14' }};
  assert.equal(familyJourney(workspace).starting.length, 3);
  const first = { ...workspace, access: { ...workspace.access, main_started_at: '2026-12-14' },
    theme_navigation: {code:BOOK_MAIN_THEMES[0].code} };
  assert.equal(familyJourney(first).model.theme.total, 3);
  assert.equal(familyJourney(first).model.theme.label, '幼い頃');
});

test('turning points preserve the chapter ID and use the new heading with older question snapshots', () => {
  const code = 'ty_20261214_turning_points';
  const oldLabel = '人生の転機と出会い';
  const label = '人生の苦難と転機';
  const question = { question_id: 'BOOK_20261214_TURNING_POINTS_CHANGE', theme_code: code, theme_label: oldLabel };
  assert.equal(BOOK_MAIN_THEMES[3].label, label);
  assert.equal(BOOK_MAIN_THEMES[3].code, code);
  assert.equal(resolveBookTheme(question).themeLabel, label);
  assert.equal(resolveBookTheme({chapter:oldLabel}).themeCode, code);
  assert.equal(currentBookThemeLabel('custom-chapter', oldLabel), oldLabel);
  const print = editionFromBookWork({ answers:[{id:'1', transcript_edited:'会社を引き継いだときの話です。'}],
    questionForAnswer:() => question });
  assert.equal(print.stories[0].themeLabel, label);
  const web = webBookSections({items:[{chapterTitle:oldLabel,transcript:'あのときのことを思い出します。'},
    {questionId:'BOOK_20261214_CHILDHOOD_HOME',themeCode:BOOK_MAIN_THEMES[0].code,transcript:'幼い頃の思い出です。'}]});
  assert.equal(web.themes.find(theme=>theme.code===code)?.label, label);
});
