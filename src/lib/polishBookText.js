// Owner and delegated editing use their respective authorized endpoints.
export async function polishBookText(client, projectId, question, text, delegated = false, style = 'narrative') {
  const questionText = question.content || question.question_text_snapshot || '';
  const {data,error} = delegated
    ? await client.functions.invoke('polish-transcript', {body: {
        answerId: crypto.randomUUID(), userQuestionId: question.user_question_id || question.id,
        bookProjectId: projectId, questionText, transcriptRaw: text}})
    : await client.functions.invoke('polish-written-answer', {body: {
        projectId, sequenceOrder: question.sequence_order, text, questionText, style}});
  const candidate = delegated ? (style === 'essay' ? data?.transcript_essay : data?.transcript_readable) : data?.candidate;
  if (error || !data?.success || !candidate?.trim()) throw Error('文章を整えられませんでした。');
  return candidate;
}
