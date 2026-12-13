import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkedBookTranscription } from '../../src/lib/bookTranscriptionResult.js';

test('accepts complete transcripts in audio order and text-only results', () => {
  assert.deepEqual(checkedBookTranscription({
    transcript_raw: '川で遊びました。\n\n冬は雪が積もりました。',
    segment_transcripts: ['川で遊びました。', '冬は雪が積もりました。'],
  }, 2).segments, ['川で遊びました。', '冬は雪が積もりました。']);
  assert.equal(checkedBookTranscription({ transcript: '文章だけ', segment_transcripts: [] }, 0).text, '文章だけ');
});

test('does not accept a rejected, incomplete or mismatched transcription as complete', () => {
  assert.throws(() => checkedBookTranscription({ transcript_raw: '', segment_transcripts: [''] }, 1),
    { code: 'empty_transcript' });
  assert.throws(() => checkedBookTranscription({ transcript_raw: '前半だけ', segment_transcripts: ['前半だけ', ''] }, 2),
    { code: 'incomplete_transcript' });
  assert.throws(() => checkedBookTranscription({ transcript_raw: '不一致', segment_transcripts: [] }, 1),
    { code: 'invalid_transcript_segments' });
});

test('BOOK review renews first-recording permission and reuses the same audio on retry', () => {
  const source = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('const handleTranscribeForReview ='), source.indexOf('const resumeStagedRecording ='));
  assert.match(handler, /\(!retryingUploadedAttempt \|\| !editMode\)/);
  assert.match(handler, /failurePoint = retryingUploadedAttempt \? "retry_permission" : "reserve"/);
  assert.match(handler, /if \(retryingUploadedAttempt\) \{\s*paths = \[\.\.\.sourceVoiceData.newAudioPaths\]/);
  assert.match(handler, /checkedBookTranscription\(aiResult, paths.length\)/);
  assert.doesNotMatch(handler, /aiResult\.transcript \|\|\s*sourceVoiceData\.transcript/);
});

test('manual text can be saved with uploaded audio when transcription did not finish', () => {
  const source = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
  assert.match(source, /recordingSegmentTranscripts: null,\s*recordingTranscriptRaw: '',\s*newAudioPaths: paths/);
  assert.equal([...source.matchAll(/input_segment_transcripts: voiceData.recordingSegmentTranscripts \?\? null,/g)].length, 2);
});
