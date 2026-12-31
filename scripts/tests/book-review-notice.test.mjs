import assert from 'node:assert/strict';
import test from 'node:test';
import { bookReviewNoticeDestination } from '../../supabase/functions/_shared/bookReviewNotice.js';

const project = '12345678-1234-4234-8234-123456789012';
const qaEmail = 'qa-inbox@example.test';
const qaOwner = {
  email: 'qa-print-flow-buyer-deadbeef@example.invalid',
  app_metadata: { qa_only: true, qa_scope: 'print-flow', qa_book_review_project_id: project },
};

test('routes only the assigned QA BOOK to the configured QA inbox', () => {
  assert.deepEqual(bookReviewNoticeDestination(qaOwner, project, qaEmail), { kind: 'qa', to: qaEmail });
  assert.deepEqual(bookReviewNoticeDestination(qaOwner, 'other-project', qaEmail), { kind: 'blocked' });
});

test('blocks incomplete QA configuration and arbitrary recipient lists', () => {
  assert.deepEqual(bookReviewNoticeDestination(qaOwner, project, ''), { kind: 'blocked' });
  assert.deepEqual(bookReviewNoticeDestination(qaOwner, project, 'qa@example.test,all@example.test'), { kind: 'blocked' });
  assert.deepEqual(bookReviewNoticeDestination({ ...qaOwner, email: 'customer@example.test' }, project, qaEmail), { kind: 'blocked' });
  const { qa_book_review_project_id, ...unassigned } = qaOwner.app_metadata;
  assert.deepEqual(bookReviewNoticeDestination({ ...qaOwner, app_metadata: unassigned }, project, qaEmail), { kind: 'blocked' });
});

test('normal notification routing ignores user-editable metadata', () => {
  assert.deepEqual(bookReviewNoticeDestination({ user_metadata: qaOwner.app_metadata }, project, qaEmail), { kind: 'operations' });
  assert.deepEqual(bookReviewNoticeDestination({ email: 'customer@example.test' }, project, qaEmail), { kind: 'operations' });
});
