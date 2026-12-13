import assert from 'node:assert/strict';
import test from 'node:test';
import { containsTranscriptionInstructions, transcribeWithVocabulary, vocabularyPrompt } from '../../supabase/functions/_shared/book-transcription-context.js';

const question = '幼い頃、楽しみにしていたおやつや食べ物はありますか？';

test('speech recognition receives vocabulary without the question or editorial directions', () => {
  assert.equal(vocabularyPrompt([{canonical_value:'花泉',context_label:'地名',reading:'はないずみ'}, {canonical_value:'花泉'}]), '花泉');
  assert.equal(vocabularyPrompt([]), '');
});

test('instruction echo is retried with the same audio and an empty prompt', async () => {
  const calls = [];
  const transcript = await transcribeWithVocabulary(async prompt => {
    calls.push(prompt);
    return prompt ? '今回の問い：'+question+'\n固有名詞の候補：花泉\n上記の表記を優先してください。' : 'よくお団子を食べました。';
  }, '花泉', question);
  assert.deepEqual(calls, ['花泉','']);
  assert.equal(transcript, 'よくお団子を食べました。');
});

test('a second prompt echo is never returned as a transcript', async () => {
  assert.equal(await transcribeWithVocabulary(async () => '今回の問い：'+question, '', question), '');
  assert.equal(await transcribeWithVocabulary(async () => question, '', question), '');
  assert.equal(containsTranscriptionInstructions('固有名詞という言葉を習った。'), false);
});

test('an actual brief recording of a name may pass the prompt-free retry', async () => {
  const calls = [];
  const transcript = await transcribeWithVocabulary(async prompt => {
    calls.push(prompt);
    return '花泉。';
  }, '花泉', question);
  assert.equal(transcript, '花泉。');
  assert.deepEqual(calls, ['花泉','']);
});
