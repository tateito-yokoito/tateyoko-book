import test from 'node:test';
import assert from 'node:assert/strict';
import { BookAnswerPhotoDraft } from '../../src/lib/bookAnswerPhotoDraft.js';

test('a failed photo upload keeps its ID for an explicit retry and cannot complete early', async () => {
  const uploaded = [];
  const registered = [];
  let attempt = 0;
  const client = {
    storage: { from: bucket => {
      assert.equal(bucket, 'photos');
      return { upload: async (path) => {
        uploaded.push(path);
        attempt += 1;
        return attempt === 1 ? { error: new Error('offline') } : { error: null };
      } };
    } },
    rpc: async (name, input) => {
      registered.push({ name, input });
      return { data: { status: 'saved', answer_id: 'answer-1' }, error: null };
    },
  };
  const draft = new BookAnswerPhotoDraft({ client, userId: 'user-1', projectId: 'project-1', questionId: 'question-1' });
  const file = { type: 'image/jpeg', size: 1000 };
  await assert.rejects(draft.add(file), /offline/);
  const pendingId = draft.pending.id;
  await assert.rejects(draft.completePhotoOnly(1, []), /写真の保存/);
  const result = await draft.add(file);
  assert.equal(result.id, pendingId);
  assert.equal(uploaded.length, 2);
  assert.equal(uploaded[0], uploaded[1]);
  assert.equal(registered[0].name, 'register_shared_question_photo');
  assert.equal(registered[0].input.input_storage_path, uploaded[0]);
  assert.equal((await draft.completePhotoOnly(1, [result.id])).answer_id, 'answer-1');
});

test('a reopened question resends its cropped JPEG with the original upload ID', async () => {
  const rows = new Map();
  const deviceDraft = {
    load: async key => rows.get(key) ?? null,
    create: async (key, value) => {
      if (!rows.has(key)) rows.set(key, structuredClone(value));
      return structuredClone(rows.get(key));
    },
    clear: async (key, id) => {
      if (rows.get(key)?.id === id) rows.delete(key);
    },
  };
  const uploaded = [];
  let attempts = 0;
  const client = {
    storage: { from: () => ({
      upload: async (path, file) => {
        assert.equal(rows.size, 1, 'The corrected image must be durable before upload');
        assert.ok(file instanceof ArrayBuffer);
        uploaded.push({ path, bytes: new TextDecoder().decode(file) });
        attempts += 1;
        return { error: attempts === 1 ? new Error('response lost') : { statusCode: 409 } };
      },
    }) },
    rpc: async () => ({ data: { status: 'saved' }, error: null }),
  };
  const options = { client, deviceDraft, userId: 'owner', projectId: 'book', questionId: 'question' };
  const initial = new BookAnswerPhotoDraft(options);
  const croppedFile = new Blob(['cropped image bytes'], { type: 'image/jpeg' });
  await assert.rejects(initial.add(croppedFile, 1), /response lost/);
  const other = new BookAnswerPhotoDraft({ ...options, userId: 'other' });
  assert.equal(await other.restore(), null);
  const reopened = new BookAnswerPhotoDraft(options);
  const pending = await reopened.restore();
  assert.equal(pending.id, initial.pending.id);
  assert.equal(await pending.file.text(), await croppedFile.text());
  await assert.rejects(reopened.add(new Blob(['different crop'], { type: 'image/jpeg' })), /再送/);
  await reopened.retry();
  assert.deepEqual(uploaded, [uploaded[0], uploaded[0]]);
  assert.equal(await reopened.restore(), null);
});

test('an existing answer retries attachment without registering a possibly committed photo again', async () => {
  let saved;
  const deviceDraft = {
    load: async () => saved ? structuredClone(saved) : null,
    create: async (_key, value) => {
      saved ??= structuredClone(value);
      return structuredClone(saved);
    },
    markRegistered: async () => { saved.registered = true; return true; },
    clear: async () => { saved = null; },
  };
  const calls = [];
  const client = {
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
    rpc: async (name, input) => {
      calls.push({ name, input });
      if (name === 'register_shared_question_photo') return { data: { status: 'saved' }, error: null };
      return { data: input.target, error: calls.length === 2 ? new Error('acknowledgement lost') : null };
    },
  };
  const options = { client, deviceDraft, userId: 'owner', projectId: 'book', questionId: 'question' };
  const first = new BookAnswerPhotoDraft(options);
  const croppedFile = new Blob(['cropped image'], { type: 'image/jpeg' });
  await assert.rejects(first.attachToAnswer(croppedFile, 'saved-answer', 0), /acknowledgement lost/);
  const reopened = new BookAnswerPhotoDraft(options);
  assert.equal((await reopened.restore()).registered, true);
  const result = await reopened.retry();
  assert.equal(result.answerId, 'saved-answer');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], calls[1]);
  assert.equal(saved, null);
});
