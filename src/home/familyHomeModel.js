import {STORY_THEMES} from '../lib/storyThemes.js';
import {BOOK_CURRICULUM_VERSION, BOOK_MAIN_THEMES, BOOK_OPENING, curriculumQuestion} from '../lib/bookCurriculum.js';

// Presentation only: the API remains authoritative for question availability.
export function familyJourney(workspace) {
  const questions = [...(workspace.questions || [])].sort((a,b) => a.sequence_order - b.sequence_order);
  const access = workspace.access || {};
  const trial = questions.filter(q => q.group === 'trial_experience');
  const versioned = workspace.curriculum_version === BOOK_CURRICULUM_VERSION;
  const starting = questions.filter(q => versioned ? curriculumQuestion(q)?.phase === 'opening'
    : ['starting_conversation','life_outline','starting_motivation'].includes(q.group) || (q.sequence_order <= 4 && q.group !== 'trial_experience'));
  const main = questions.filter(q => q.theme_code && q.group !== 'trial_experience' && !starting.includes(q));
  let stage = 'trial', pool = trial;
  if (access.refunded || (access.paid && !access.can_create && access.production_started_at)) stage = 'inactive';
  else if (access.main_started_at) {stage = 'main'; pool = main;}
  else if (access.paid && !access.production_started_at) {stage = 'startingConsent'; pool = starting;}
  else if (access.paid) {
    pool = starting;
    stage = ['chapter_complete','theme_intro','completed'].includes(workspace.ritual_step) ? 'mainConsent' : 'starting';
  } else if (trial.length && trial.every(q => q.answered === true)) stage = 'purchase';
  const next = pool.find(q => q.available && !q.answered && !q.skipped) || (stage === 'main' ? null : pool.find(q => q.available && !q.skipped)) || null;
  const basic = main.filter(q => versioned ? curriculumQuestion(q)?.kind === 'basic'
    : !q.theme_extra_id && !['custom_story','theme_extra','opening_free'].includes(q.question_role));
  const mainComplete = stage === 'main' && basic.some(q => q.answered === true)
    && basic.every(q => q.answered === true || q.skipped === true);
  const themes = versioned ? BOOK_MAIN_THEMES : STORY_THEMES;
  const theme = themes.find(t => t.code === workspace.theme_navigation?.code || (!workspace.theme_navigation && t.code === next?.theme_code)) || themes[0];
  const sameTheme = stage === 'main' ? main.filter(q => q.theme_code === theme.code &&
    (!versioned || curriculumQuestion(q)?.kind === 'basic')) : pool;
  const isStarting = ['starting','startingConsent','mainConsent'].includes(stage);
  return {stage, next, pool, main, basic, starting, mainComplete, model: {
    phase: 'beginning', storyCount: workspace.answers?.length || 0,
    theme: {label: isStarting ? BOOK_OPENING.label : theme.label, order: isStarting ? null : theme.order,
      total: sameTheme.length, answered: sameTheme.filter(q => q.answered).length},
    copy: {description: isStarting ? 'これから残したいことを、\nあなたの言葉で。' : theme.opening || 'あの頃の景色を、\nもう少し辿ってみる。',
      action: stage === 'purchase' ? '続きを残す' : stage === 'startingConsent' ? 'はじまりの章へ' : stage === 'mainConsent' ? '本編へ進む' : '次の問いへ'},
  }};
}

export function familyBookReviewMode(workspace, journey) {
  if (!workspace.access?.paid || journey.stage === 'inactive') return false;
  const hasPendingBasic = journey.stage === 'main' && journey.basic.some(question => !question.answered && !question.skipped);
  return journey.mainComplete || Boolean(workspace.confirmation?.started_at && !hasPendingBasic);
}
