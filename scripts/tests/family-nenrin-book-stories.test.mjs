import assert from 'node:assert/strict';
import test from 'node:test';
import { familyPlaceBookStories } from '../../src/lib/familyPlaceData.js';

test('the family ring lists saved BOOK stories regardless of body inclusion', async () => {
  const questions = [
    { id: 'intro', status: 'answered', meta_json: { include_in_book_body: false } },
    { id: 'private', status: 'answered', meta_json: { include_in_book_body: 'false' } },
    { id: 'draft', status: 'pending' },
  ];
  const tables = {
    user_questions: questions,
    answers: questions.map(({ id }) => ({
      id,
      user_question_id: id,
      book_project_id: 'book',
      transcript_edited: 'Example',
      answer_personal_only: id === 'private',
    })),
  };
  const client = {
    rpc: async () => ({ data: [] }),
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        order() { return this; },
        then(resolve) { return Promise.resolve({ data: tables[table] || [] }).then(resolve); },
      };
    },
  };
  const stories = await familyPlaceBookStories(client, 'person', [
    { id: 'book', status: 'active', access_status: 'paid' },
  ]);
  assert.deepEqual(stories.map(({ id, visibility }) => [id, visibility]), [
    ['intro', 'family'],
    ['private', 'private'],
  ]);
  assert.deepEqual(await familyPlaceBookStories(client, 'person', []), []);
});
