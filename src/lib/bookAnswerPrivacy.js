const operations = {
  save_answer_text: 'text',
  complete_book_answer_with_photos: 'photos',
  commit_answer_recording_with_segments: 'recording',
  complete_book_recording_with_photos: 'recording_with_photos',
};

export function saveBookAnswerWithPrivacy(client, procedure, parameters, locked = false) {
  if (!locked) return client.rpc(procedure, parameters);
  if (!operations[procedure]) throw new Error('非公開の回答を保存できませんでした。');
  return client.rpc('save_owned_answer_with_privacy', {
    input_operation: operations[procedure],
    input_parameters: parameters,
    input_private: true,
  });
}
