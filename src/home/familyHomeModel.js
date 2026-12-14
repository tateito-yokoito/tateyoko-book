import {STORY_THEMES} from '../lib/storyThemes.js';

// Presentation only: the API remains authoritative for question availability.
export function familyJourney(workspace) {
  const questions = [...(workspace.questions || [])].sort((a,b) => a.sequence_order - b.sequence_order);
  const access = workspace.access || {};
  const trial = questions.filter(q => q.group === 'trial_experience');
  const starting = questions.filter(q => ['starting_conversation','life_outline','starting_motivation'].includes(q.group) || (q.sequence_order <= 4 && q.group !== 'trial_experience'));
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
  const mainComplete = stage === 'main' && pool.length > 0
    && pool.every(q => q.answered === true || q.skipped === true);
  const theme = STORY_THEMES.find(t => t.code === next?.theme_code) || STORY_THEMES[0];
  const sameTheme = stage === 'main' ? main.filter(q => q.theme_code === theme.code) : pool;
  const isStarting = ['starting','startingConsent','mainConsent'].includes(stage);
  return {stage, next, pool, main, starting, mainComplete, model: {
    phase: 'beginning', storyCount: workspace.answers?.length || 0,
    theme: {label: isStarting ? 'はじまりの章' : theme.label, order: isStarting ? null : theme.order,
      total: sameTheme.length, answered: sameTheme.filter(q => q.answered).length},
    copy: {description: isStarting ? 'これから残したいことを、\nあなたの言葉で。' : theme.opening || 'あの頃の景色を、\nもう少し辿ってみる。',
      action: stage === 'purchase' ? '続きを残す' : stage === 'startingConsent' ? 'はじまりの章へ' : stage === 'mainConsent' ? '本編へ進む' : '次の問いへ'},
  }};
}
