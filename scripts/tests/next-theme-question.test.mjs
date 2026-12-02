import assert from 'node:assert/strict';
import test from 'node:test';
import { nextInChapter } from '../../src/lib/bookChapter.js';
import { nextThemeQuestion } from '../../src/lib/nextThemeQuestion.js';

test('extra question appended after the main sequence resumes at the next theme', () => {
  const questions = [
    { sequence_order: 4, theme_order: 1, status: 'answered' },
    { sequence_order: 5, theme_order: 2, status: 'pending' },
    { sequence_order: 27, theme_order: 1, question_role: 'theme_extra', status: 'answered' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 1, sequenceOrder: 5 });
});

test('a completed or skipped question is not reopened', () => {
  const questions = [
    { sequence_order: 5, theme_order: 2, status: 'answered' },
    { sequence_order: 6, theme_order: 2, status: 'skipped' },
    { sequence_order: 7, theme_order: 2, status: 'pending' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 2, sequenceOrder: 7 });
});

test('a recovered earlier theme continues after later themes already completed', () => {
  const questions = [
    { sequence_order: 5, theme_order: 1, status: 'answered' },
    { sequence_order: 8, theme_order: 2, status: 'answered' },
    { sequence_order: 9, theme_order: 2, status: 'answered' },
    { sequence_order: 11, theme_order: 3, status: 'skipped' },
    { sequence_order: 13, theme_order: 4, status: 'pending' },
  ];
  assert.deepEqual(nextThemeQuestion(questions, 1), { index: 4, sequenceOrder: 13 });
});

test('the chapter menu is reached before a pending question in another chapter', () => {
  const opening = [1, 2, 3].map(n => ({
    id: String(n), available: true, answered: n < 3, sequence_order: n, group: 'starting_conversation',
  }));
  const questions = [...opening, { id: '4', available: true, sequence_order: 4, theme_code: 'ty_theme_childhood' }];
  assert.equal(nextInChapter(questions, opening[1]), opening[2]);
  assert.equal(nextInChapter(questions, opening[2]), undefined);
});
