import {resolveBookTheme} from './bookTheme.js';

export function bookChapter(q) {
  const group = q.group || q.onboarding_group;
  const labels = {starting_conversation:'はじめの会話',life_outline:'人生のあゆみ',starting_motivation:'はじまりの章',trial_experience:'無料の3問'};
  if (labels[group]) return {code:group,label:labels[group]};
  const theme = resolveBookTheme(q);
  const label = theme.themeLabel || q.chapter || q.chapter_label || 'この章';
  return {code:theme.themeCode || q.theme_code || label,label,order:theme.themeOrder};
}

export function chapterQuestions(questions,current) {
  return questions.filter(q => q.available && bookChapter(q).code === bookChapter(current).code);
}

export function nextInChapter(questions,current) {
  const pending = chapterQuestions(questions,current).filter(q => q.id !== current.id && !q.answered && !q.skipped);
  return pending.find(q => q.sequence_order > current.sequence_order) || pending[0];
}
