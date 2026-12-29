import test from 'node:test';
import assert from 'node:assert/strict';
import { groupSampleWebBook } from '../../src/lib/sampleWebBookThemes.js';
import { webBookSections, webBookStorySequence } from '../../src/lib/webBook.js';

test('demo uses the present themes without changing the sample publication or its media IDs', () => {
  const original = { items:Array.from({ length:21 }, (_, index) => Object.freeze({
    order:index + 1, question:`Question ${index + 1}`, chapterTitle:'Legacy',
    transcript:`Story ${index + 1}`, audio:[{ assetIndex:4 }], photos:[{ assetIndex:2 }],
  })) };
  const grouped = groupSampleWebBook(original);
  const sections = webBookSections(grouped);
  assert.deepEqual(sections.themes.map(theme => [theme.label, theme.items.map(item => item.order)]), [
    ['幼い頃のこと', [4, 2]],
    ['学生時代', [5]],
    ['好きなこと', [1]],
    ['仕事・役割', [7, 9, 11]],
    ['家族の記憶', [12, 13, 14, 15, 16]],
    ['人生の苦難と転機', [6, 8, 20]],
    ['今とこれから', [3, 10, 17, 18, 19, 21]],
  ]);
  const sequence = webBookStorySequence(grouped);
  assert.equal(sequence.length, original.items.length);
  assert.equal(new Set(sequence.map(entry => entry.item.order)).size, original.items.length);
  for (const { item } of sequence) {
    const source = original.items[item.order - 1];
    assert.equal(source.chapterTitle, 'Legacy');
    assert.equal(item.question, source.question);
    assert.equal(item.transcript, source.transcript);
    assert.equal(item.photos, source.photos);
    assert.equal(item.audio, source.audio);
  }
});
