import {resolveBookTheme} from '../lib/bookTheme.js';

// Follow the next question. For a completed chapter use its last accessible question.
export function familyApprovedHomeData(workspace, journey) {
  const questionSet = (workspace.questions || []).map(question => ({
    ...question,
    onboarding_group: question.group || question.onboarding_group,
    status: question.answered ? 'answered' : question.skipped ? 'skipped' : 'pending',
  }));
  const current = journey.next || journey.main?.findLast(q => q.available && q.answered)
    || journey.main?.find(q => q.available) || questionSet[0];
  const currentIndex = Math.max(0, questionSet.findIndex(question => question.id === current?.id));
  const {themeLabel,themeOrder} = resolveBookTheme(current);
  return {
    questionSet, currentIndex,
    themeProgress: journey.stage === 'main' && themeLabel
      ? {currentTheme:{label:themeLabel,order:themeOrder}} : null,
  };
}
