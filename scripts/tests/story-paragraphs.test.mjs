import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPolishedStoryVariants, joinStoryPassages } from '../../src/lib/storyParagraphs.js';

const spoken = 'そうですね、よく覚えてます。父が「行こう」と言ったんです。\n\n店では二人でお茶を飲んで、夕方まで話してましたね。次の朝も出かけました。';

test('generated paragraphs survive without reflow based on sentence count or length', () => {
  const result = buildPolishedStoryVariants({}, {
    transcript_clean: '元の文字起こし',
    transcript_readable: spoken,
    transcript_essay: spoken,
  }, '入力');
  assert.equal(result.transcriptReadable, spoken);
  assert.equal(result.transcriptEssay, spoken);
  assert.equal(result.transcriptClean, '元の文字起こし');
});

test('appending a recording preserves earlier paragraphs and separates the new passage', () => {
  const previous = '前の話です。\n\nもう一つ思い出しました。';
  assert.equal(
    buildPolishedStoryVariants({}, {transcript_readable: spoken}, '追加した録音', previous).transcriptReadable,
    previous + '\n\n' + spoken,
  );
  assert.equal(joinStoryPassages(null, ''), '');
  assert.equal(buildPolishedStoryVariants({}, {}, spoken, previous).transcriptEssay, '');
});
