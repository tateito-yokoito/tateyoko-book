import {resolveBookTheme} from './bookTheme.js';

export function isOpeningFreeQuestion(question) {
  return question?.onboarding_group === 'starting_conversation'
    && question.question_id === 'BOOK_OPTIONAL_OPENING_FREE';
}

export function bookChapter(q) {
  const group = q.group || q.onboarding_group;
  const labels = {starting_conversation:'はじめの会話',life_outline:'人生のあゆみ',starting_motivation:'はじまりの章',trial_experience:'無料の3問'};
  if (labels[group]) return {code:group,label:labels[group]};
  const theme = resolveBookTheme(q);
  const label = theme.themeLabel || q.chapter || q.chapter_label || 'この章';
  return {code:theme.themeCode || q.theme_code || label,label,order:theme.themeOrder};
}

export function chapterQuestions(questions,current) {
  return questions.filter(q => q.available && bookChapter(q).code === bookChapter(current).code)
    .sort((left,right) => left.sequence_order - right.sequence_order);
}

export function nextInChapter(questions,current) {
  return chapterQuestions(questions,current).find(q => !q.skipped && q.sequence_order > current.sequence_order);
}

export function previousInChapter(questions,current) {
  return chapterQuestions(questions,current).filter(q => q.sequence_order < current.sequence_order).at(-1);
}


// Browse the available questions in display order without changing their status.
export function adjacentBookQuestions(questions, current, { acrossChapters = false } = {}) {
  const ordered = acrossChapters
    ? questions.filter(q => q.available).sort((left,right) => left.sequence_order - right.sequence_order)
    : chapterQuestions(questions, current);
  return {
    previous: ordered.findLast(q => q.sequence_order < current.sequence_order),
    next: ordered.find(q => q.sequence_order > current.sequence_order),
  };
}

export function withChapterPositions(questions) {
  const counts = new Map();
  return questions.map(question => {
    if (question.is_active === false) return question;
    const chapter = bookChapter(question).label;
    const chapterPosition = (counts.get(chapter) || 0) + 1;
    counts.set(chapter, chapterPosition);
    return {...question, chapterPosition};
  });
}
