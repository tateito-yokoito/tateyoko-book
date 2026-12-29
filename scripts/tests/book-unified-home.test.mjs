import test from 'node:test';
import assert from 'node:assert/strict';
import {familyJourney} from '../../src/home/familyHomeModel.js';
import {familyApprovedHomeData} from '../../src/home/familyApprovedHomeData.js';
import {homeQuestionHeading} from '../../src/home/homeQuestionHeading.js';
import {STORY_THEMES} from '../../src/lib/storyThemes.js';
import {BOOK_MAIN_THEMES,BOOK_CURRICULUM_VERSION} from '../../src/lib/bookCurriculum.js';

function heading(workspace) {
  const {questionSet,currentIndex,themeProgress}=familyApprovedHomeData(workspace,familyJourney(workspace));
  return homeQuestionHeading(questionSet,currentIndex,themeProgress);
}
for(const [version,themes] of [['legacy',STORY_THEMES],[BOOK_CURRICULUM_VERSION,BOOK_MAIN_THEMES]]){
  for(const theme of themes)test(theme.code+' follows the active or last answered chapter',()=>{
    const question={id:'current',sequence_order:6,theme_code:theme.code,available:true};
    const workspace={access:{paid:true,main_started_at:true,production_started_at:true,can_create:true},
      curriculum_version:version,questions:[{...question,id:'earlier',sequence_order:5,answered:true,theme_code:themes[0].code},question]};
    const expected={eyebrow:'テーマ'+theme.order,title:theme.label};
    assert.deepEqual(heading(workspace),expected);
    question.answered=true;
    assert.deepEqual(heading(workspace),expected);
  });
}
test('interview chapter retains its own title and order',()=>{
  assert.deepEqual(homeQuestionHeading([{theme_code:'chapter-7',theme_label:'父の手紙',theme_order:3}]),{eyebrow:'テーマ3',title:'父の手紙'});
});
test('intro takes precedence over numbered themes',()=>{
  assert.equal(homeQuestionHeading([{onboarding_group:'starting_conversation',theme_code:STORY_THEMES[0].code}]).title,'はじめの会話');
});
