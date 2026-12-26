import catalog from '../../supabase/functions/_shared/book-curriculum-20261214.json' with {type:'json'};
import { STORY_THEMES } from './storyThemes.js';

const questionById = new Map(catalog.questions.map(question => [question.id, question]));
const themeCode = id => 'ty_20261214_' + id;
const themeById = new Map(catalog.themes.map(theme => [theme.id, theme]));

export const BOOK_CURRICULUM_VERSION = catalog.version;
export const BOOK_MAIN_THEMES = catalog.themes.filter(theme => theme.order > 0).map(theme => {
  const legacy = STORY_THEMES.find(item => item.code === 'ty_theme_' + theme.id);
  return { ...legacy, code: themeCode(theme.id), order: theme.order,
    label: theme.label, summary: theme.purpose, themeCount: 6 };
});
export const BOOK_APPENDIX = { code: themeCode('likes_appendix'), order: 7,
  label: themeById.get('opening').appendixLabel };
export const BOOK_OPENING = { code: themeCode('opening'), order: 0,
  label: themeById.get('opening').label };
export const BOOK_FREE_QUESTIONS = catalog.freeQuestionIds.map(id => questionById.get(id));

export function curriculumQuestion(question) {
  return questionById.get(question?.question_id || question?.questionId || question?.id) ?? null;
}

export function curriculumTheme(code) {
  return [BOOK_OPENING, ...BOOK_MAIN_THEMES, BOOK_APPENDIX].find(theme => theme.code === code);
}

export function renamedCurriculumThemeForLabel(label) {
  const record = catalog.themes.find(theme => theme.previousLabels &&
    (theme.label === label || theme.previousLabels.includes(label)));
  return record ? curriculumTheme(themeCode(record.id)) : undefined;
}

export function currentBookThemeLabel(code, label) {
  const renamed = themeById.get('turning_points');
  if (code === themeCode(renamed.id) || code === 'ty_theme_turning_points' ||
      (!code && renamed.previousLabels?.includes(label))) return renamed.label;
  return label;
}

export function storyThemesFor(questions = []) {
  return questions.some(question => curriculumQuestion(question)) ? BOOK_MAIN_THEMES : STORY_THEMES;
}

export function questionListTitle(question) {
  return curriculumQuestion(question)?.title || question?.content || question?.text || question?.question_text_snapshot || '';
}

export function curriculumExtraOptions(code, questions) {
  const theme = curriculumTheme(code);
  if (!theme) return null;
  const answered = new Set(questions.filter(question => question.status === 'answered' || question.answered)
    .map(question => question.question_id || question.id));
  return catalog.questions.filter(question => question.kind === 'extra' &&
    (question.phase === 'after-main' ? code === BOOK_APPENDIX.code : code === themeCode(question.themeId)) &&
    !answered.has(question.id)).map(question => ({
      id: question.id, kind: 'extra', title: question.title, text: question.question,
    }));
}

export function curriculumExtraGroups(questions) {
  return [BOOK_APPENDIX, ...BOOK_MAIN_THEMES].map(theme => ({
    theme, options: curriculumExtraOptions(theme.code, questions),
  })).filter(group => group.options.length);
}

export function curriculumRequestOptions(code, questions = []) {
  const theme = BOOK_MAIN_THEMES.find(item => item.code === code);
  if (!theme) return null;
  const id = code.slice('ty_20261214_'.length);
  const answered = new Set(questions.filter(question => question.status === 'answered' || question.answered)
    .map(question => question.question_id || question.id));
  return [...catalog.questions.filter(question => question.themeId === id &&
      (question.kind === 'basic' || !answered.has(question.id))),
    ...catalog.requestPerspectives.filter(question => question.themeId === id)]
    .map(question => ({id: question.id, title: question.title, text: question.question, kind: 'extra'}));
}

export function curriculumThemeForQuestion(question) {
  const record = curriculumQuestion(question);
  if (!record) return undefined;
  return curriculumTheme(record.phase === 'after-main' ? BOOK_APPENDIX.code : themeCode(record.themeId));
}

export function curriculumStoryTitle(answer, body) {
  const explicit = answer.title || answer.meta_json?.story_title || answer.meta_json?.photo_story_title;
  if (String(explicit || '').trim()) return explicit.trim();
  const first = String(body || '').trim().split(/[。！？\n]/u)[0];
  return first ? Array.from(first).slice(0, 34).join('') : '写真で残す思い出';
}

export function sortCurriculumStories(stories) {
  if (!stories.some(story => curriculumTheme(story.themeCode))) return stories;
  return [...stories].sort((a,b) => (a.themeOrder ?? Infinity) - (b.themeOrder ?? Infinity));
}
