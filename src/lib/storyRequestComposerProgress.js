const PREFIX = 'story-request-composer:v1';

export function storyRequestProgressKey(projectId, themeCode) {
  return projectId && themeCode ? `${PREFIX}:${projectId}:${themeCode}` : null;
}

export function readStoryRequestProgress(key, storage = globalThis.localStorage) {
  if (!key) return null;
  try {
    const value = JSON.parse(storage.getItem(key) || 'null');
    if (!value || value.version !== 1) return null;
    return {
      status: ['editing', 'creating', 'created'].includes(value.status) ? value.status : 'editing',
      step: value.step === 'questions' && value.recipientPersonId !== undefined ? 'questions' : 'recipient',
      selected: Array.isArray(value.selected) ? value.selected.filter(item => typeof item === 'string').slice(0, 3) : [],
      ...(value.edits && typeof value.edits === 'object' ? {edits:value.edits} : {}),
      ...(typeof value.themeCode === 'string' ? { themeCode: value.themeCode } : {}),
      ...(typeof value.sentThemeCode === 'string' ? { sentThemeCode: value.sentThemeCode } : {}),
      ...(Array.isArray(value.customQuestions) ? {
        customQuestions: value.customQuestions.filter(item => typeof item === 'string').slice(0, 3)
          .map(item => item.slice(0, 500)),
      } : {}),
      custom: typeof value.custom === 'string' ? value.custom.slice(0, 500) : '',
      recipientName: typeof value.recipientName === 'string' ? value.recipientName.slice(0, 80) : '',
      relationship: typeof value.relationship === 'string' ? value.relationship.slice(0, 80) : '',
      ...(Object.hasOwn(value, 'recipientPersonId') && {
        recipientPersonId: typeof value.recipientPersonId === 'string' ? value.recipientPersonId : '',
        relationshipCategory: typeof value.relationshipCategory === 'string' ? value.relationshipCategory.slice(0, 80) : '',
        relationshipDetail: typeof value.relationshipDetail === 'string' ? value.relationshipDetail.slice(0, 80) : '',
        hints: typeof value.hints === 'string' ? value.hints.slice(0, 250) : '',
      }),
      requestId: typeof value.requestId === 'string' ? value.requestId : null,
      createStartedAt: typeof value.createStartedAt === 'string' ? value.createStartedAt : null
    };
  } catch { return null; }
}

export function writeStoryRequestProgress(key, progress, storage = globalThis.localStorage) {
  if (!key) return;
  try { storage.setItem(key, JSON.stringify({ version: 1, ...progress })); } catch {}
}

export function clearStoryRequestProgress(key, storage = globalThis.localStorage) {
  if (!key) return;
  try { storage.removeItem(key); } catch {}
}

export function requestMatchesCreatingDraft(request, draft) {
  if (!request || !draft?.createStartedAt) return false;
  const started = Date.parse(draft.createStartedAt);
  const created = Date.parse(request.created_at);
  if (!Number.isFinite(started) || !Number.isFinite(created) || created < started - 10000) return false;
  if (draft.recipientPersonId) {
    if (request.recipient_person_id !== draft.recipientPersonId) return false;
  } else if (request.recipient_person_id || request.recipient_name !== draft.recipientName.trim()
    || request.relationship_label !== draft.relationship.trim()) return false;
  const custom = draft.customQuestions ?? [draft.custom];
  const expected = [...draft.selected, ...custom.map(text => text?.trim()).filter(Boolean).map(text => `custom:${text}`)];
  const actual = (request.selected_questions || []).map(question => question.sourceQuestionId
    ? `source:${question.sourceQuestionId}`
    : question.sourceQuestionKey?.startsWith('extra:')
      ? question.sourceQuestionKey
      : `custom:${question.prompt}`);
  return JSON.stringify(expected) === JSON.stringify(actual);
}

export function buildStoryRequestQuestionPayload(selected, custom, available, edits = {}, customThemeCode) {
  const questions = selected.map(key => {
    const item = available.find(question => question.key === key);
    if (!item) throw new Error('選択した質問を確認できませんでした');
    const source = item.kind === 'source' ? { sourceQuestionId: item.id } : { extraId: item.id };
    if (item.themeCode) source.themeCode = item.themeCode;
    return typeof edits[key] === 'string' && edits[key].trim()
      ? {...source, editedText:edits[key].trim()} : source;
  });
  const customTexts = Array.isArray(custom) ? custom : [custom];
  for (const text of customTexts.map(text => text.trim()).filter(Boolean)) {
    questions.push(customThemeCode ? { customText: text, themeCode: customThemeCode } : { customText: text });
  }
  if (questions.length > 3) throw new Error('質問は3つまで選べます');
  return questions;
}

export function storyRequestWorkspaceQuestions(questions) {
  return questions.map(question => ({
    ...question,
    user_question_id: question.user_question_id || question.id,
    content: question.content || question.text,
    status: question.answered ? 'answered' : question.status,
  }));
}
