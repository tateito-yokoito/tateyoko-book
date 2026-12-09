import assert from 'node:assert/strict';
import test from 'node:test';
import { adjacentBookQuestions } from '../../src/lib/bookChapter.js';

const first = {id:'first', chapter:'幼い頃', sequence_order:10, available:true, answered:true};
const hidden = {id:'hidden', chapter:'学生時代', sequence_order:20, available:false};
const current = {id:'current', chapter:'学生時代', sequence_order:30, available:true};
const next = {id:'next', chapter:'学生時代', sequence_order:40, available:true, skipped:true};
const questions = [next, current, hidden, first];

test('BOOK browsing includes available answered and previously skipped questions', () => {
  assert.deepEqual(adjacentBookQuestions(questions, current, {acrossChapters:true}), {previous:first, next});
  assert.equal(next.skipped,true);
});

test('question controls offer only real destinations and honor chapter restrictions', () => {
  assert.deepEqual(adjacentBookQuestions(questions, current), {previous:undefined, next});
  assert.deepEqual(adjacentBookQuestions(questions, first, {acrossChapters:true}), {previous:undefined, next:current});
  assert.deepEqual(adjacentBookQuestions(questions, next, {acrossChapters:true}), {previous:current, next:undefined});
});
