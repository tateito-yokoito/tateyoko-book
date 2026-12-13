import assert from 'node:assert/strict';
import test from 'node:test';
import { requireExperienceProcessing } from '../../supabase/functions/_shared/experience-access.ts';

const project = '10000000-0000-0000-0000-000000000001';
const actor = '10000000-0000-0000-0000-000000000002';
const question = '10000000-0000-0000-0000-000000000003';
const answer = '10000000-0000-0000-0000-000000000004';
const audioPath = actor + '/' + project + '/' + answer + '/part-01-' + answer + '.mp4';

globalThis.Deno = { env: { get: key => ({
  SUPABASE_URL: 'https://zpswxefgfabzvxdbtyvq.supabase.co',
  FAMILY_TEST_ENABLED: 'true',
})[key] } };

function database({ storedAnswer = null, permit = {}, family = true, release = true, canProcess = true, canWrite = true, paid = true } = {}) {
  const assertions = [];
  const admin = {
    from(table) {
      const filters = {};
      return {
        select() { return this; },
        eq(column, value) { filters[column] = value; return this; },
        gt(column, value) { filters[column] = value; return this; },
        async maybeSingle() {
          if (table === 'answers') return { data: storedAnswer };
          assert.equal(table, 'trial_audio_upload_permits');
          const reservation = {
            project_id: project, answer_id: answer, actor_id: actor, question_id: question,
            expires_at: new Date(Date.now() + 60000).toISOString(),
            ...permit,
          };
          const matches = Object.entries(filters).every(([key, value]) =>
            key === 'expires_at' ? reservation[key] > value : reservation[key] === value
          );
          return { data: matches ? reservation : null };
        },
      };
    },
    async rpc(name, args) {
      switch (name) {
        case 'unpaid_trial_project': return { data: !paid };
        case 'unpaid_trial_question': return { data: false };
        case 'family_managed': return { data: family };
        case 'family_release_actor_allowed': return { data: release };
        case 'family_assert_operation':
          assertions.push(args.answer);
          if (!family) return { data: false };
          if (!canProcess || (args.answer && !storedAnswer)) return { error: { code: '42501' } };
          return { data: true };
        case 'experience_data_allowed': return { data: canWrite };
        case 'assert_experience_processing': return {};
        default: throw new Error('Unexpected RPC ' + name);
      }
    },
  };
  return { admin, assertions };
}

function authorize(db, paths = [audioPath], questionId = question) {
  return requireExperienceProcessing(db.admin, project, actor, answer, questionId, 'default', paths);
}

test('a reserved first family recording can be transcribed before its answer is saved', async () => {
  const db = database();
  await authorize(db);
  assert.deepEqual(db.assertions, [null]);
});

test('ordinary recording and already-saved family answer processing still work', async () => {
  await authorize(database({ family: false }), []);
  const db = database({ storedAnswer: { book_project_id: project, user_question_id: question } });
  await authorize(db);
  assert.deepEqual(db.assertions, [answer]);
});

test('unreserved recordings, out-of-scope files and stale permits are rejected', async () => {
  for (const key of ['project_id', 'answer_id', 'actor_id', 'question_id', 'expires_at']) {
    await assert.rejects(authorize(database({ permit: { [key]: '' } })), /forbidden/i);
  }
  for (const paths of [[], [audioPath, audioPath.replace(project, question)], [audioPath.replace(actor, question)], [audioPath + '/part-02.mp4']]) {
    await assert.rejects(authorize(database(), paths), /forbidden/i);
  }
  await assert.rejects(authorize(database(), [audioPath], actor), /forbidden/i);
});

test('the rollout, processing permission and access checks still apply', async () => {
  await assert.rejects(authorize(database({ release: false })), /release denied/i);
  await assert.rejects(authorize(database({ canProcess: false })), /forbidden/i);
  await assert.rejects(authorize(database({ canWrite: false })), /suspended/i);
  await assert.rejects(authorize(database({ paid: false })), /購入後/);
  await assert.rejects(authorize(database({
    storedAnswer: { book_project_id: actor, user_question_id: question },
  })), /forbidden/i);
});
