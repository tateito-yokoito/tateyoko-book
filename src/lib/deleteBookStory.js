export async function deleteEditableBookStory(client, { projectId, answerId, questionId, textRevision }) {
  const result = await client.rpc('delete_editable_book_story', {
    input_project_id:projectId, input_answer_id:answerId,
    input_question_id:questionId, input_text_revision:textRevision ?? 0,
  });
  if (result.error) throw new Error(result.error.code === 'PT409'
    ? '語りが更新されています。一覧を開き直してご確認ください。'
    : '語りを削除できませんでした。一覧を開き直してご確認ください。');
}
