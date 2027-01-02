import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookPublicationNoticeText, bookPublicationShelfUrl, notifyBookPublished
} from '../../supabase/functions/_shared/bookPublicationNotice.js';

const orderId = '7f041f5c-847e-44b8-8741-146adf4888a1';
const projectId = 'c49e43c3-f781-4296-8499-e449d937d12f';
const userId = '8b2fd18f-2623-4e7f-ae4c-3bd826651a1d';
const publicationId = 'b2f581ec-37f1-4b1f-97a0-d54e40bc2c7a';
const revisionId = '854f25e9-7571-4624-978a-c8e06c64f601';
const retryId = 'f9236094-de09-40ad-afd3-8dae439c5126';
const laterAttemptAt = '2027-01-02T13:16:00.000Z';

function fixture(preference = { is_active: true, line_enabled: false, email_enabled: true }, { failSentUpdate = false } = {}) {
  const row = { order_id: orderId, book_project_id: projectId,
    status: 'approved', approved_revision_id: revisionId, publication_notice_state: 'pending' };
  const tables = {
    book_ops_cases: [row], book_projects: [{ id: projectId, owner_user_id: userId }],
    voice_publications: [{ id: publicationId, book_project_id: projectId,
      status: 'published', snapshot_metadata: { revisionId } }],
    notification_preferences: preference ? [{ user_id: userId, ...preference }] : [],
    line_notification_connections: []
  };
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.patch = null; this.columns = null; }
    update(patch) { this.patch = patch; return this; }
    select(columns) { this.columns = columns; return this; }
    eq(field, value) { this.filters.push([field, value]); return this; }
    run() {
      const matches = tables[this.table].filter(item => this.filters.every(([field, value]) => item[field] === value));
      if (failSentUpdate && this.patch?.publication_notice_state === 'sent') return { error: Error('state write failed') };
      if (this.patch) matches.forEach(item => Object.assign(item, this.patch));
      const data = matches[0] || null;
      return { data: data && this.columns ? Object.fromEntries(this.columns.split(',').map(key => [key, data[key]])) : data, error: null };
    }
    maybeSingle() { return Promise.resolve(this.run()); }
    single() { return Promise.resolve(this.run()); }
    then(resolve, reject) { return Promise.resolve(this.run()).then(resolve, reject); }
  }
  return { row, publication: tables.voice_publications[0], db: {
    from: table => new Query(table),
    async rpc(name, args) {
      assert.equal(name, 'claim_book_publication_notice_retry');
      assert.equal(args.input_order_id, orderId);
      assert.equal(args.input_publication_id, publicationId);
      assert.equal(args.input_actor, userId);
      assert.equal(args.input_reason, '配信履歴で未達を確認');
      if (row.publication_notice_state !== 'failed'
        || row.publication_notice_attempted_at !== args.input_failed_attempt_at) return { data: null };
      row.publication_notice_state = 'sending';
      row.publication_notice_attempted_at = laterAttemptAt;
      return { data: { retryId, attemptedAt: laterAttemptAt } };
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: 'test@example.com' } }, error: null }) } }
  } };
}

const env = name => ({ APP_URL: 'https://www.tateito-yokoito.jp/?app=1',
  RESEND_API_KEY: 'test-key' })[name];

test('publication notice keeps the agreed copy and links to the bookshelf', () => {
  const url = bookPublicationShelfUrl('https://www.tateito-yokoito.jp/?app=1');
  assert.equal(url, 'https://www.tateito-yokoito.jp/?library=1');
  const message = bookPublicationNoticeText(url);
  assert.match(message, /あなたのたて糸♾️よこ糸ブックが完成しました/);
  assert.match(message, /お手元に届くまで/);
  assert.match(message, /Webブックを公開しました/);
  assert.match(message, /\?library=1/);
});

test('one successful publication notice cannot be delivered twice', async () => {
  const { db, row } = fixture();
  const calls = [];
  const request = async (url, options) => { calls.push({ url, options }); return { ok: true }; };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'email');
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'unchanged');
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0].options.body).subject, '【たて糸♾️よこ糸】Webブックを公開しました');
  assert.equal(calls[0].options.headers['Idempotency-Key'], `book-published/${orderId}`);
  assert.equal(row.publication_notice_state, 'sent');
  assert.ok(row.publication_notice_sent_at);
});

test('provider failure keeps publication claim and does not retry automatically', async () => {
  const { db, row } = fixture();
  let calls = 0;
  const request = async () => { calls++; return { ok: false, status: 503 }; };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'failed');
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'unchanged');
  assert.equal(calls, 1);
  assert.equal(row.publication_notice_state, 'failed');
  assert.equal(row.publication_notice_error, 'Delivery failed');
});

test('explicitly disabled notifications do not contact a provider', async () => {
  const { db, row } = fixture({ is_active: false, line_enabled: false, email_enabled: false });
  const request = () => { throw Error('unexpected send'); };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'unavailable');
  assert.equal(row.publication_notice_state, 'unavailable');
});

test('a failed or mismatched publication sends no notice', async () => {
  const { db, publication } = fixture();
  publication.status = 'prepared';
  const request = () => { throw Error('unexpected send'); };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'not-published');
  publication.status = 'published';
  publication.snapshot_metadata.revisionId = 'different-revision';
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'not-published');
});


test('only one confirmed retry can claim a failed attempt and use a fresh delivery key', async () => {
  const { db, row } = fixture();
  const calls = [];
  const request = async (_url, options) => {
    calls.push(options.headers['Idempotency-Key']);
    return { ok: calls.length > 1 };
  };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), 'failed');
  const retry = { failedAttemptAt: row.publication_notice_attempted_at,
    actorId: userId, reason: '配信履歴で未達を確認' };
  const retryNotice = () => notifyBookPublished(db, orderId, projectId, publicationId, { env, request, retry });
  assert.deepEqual((await Promise.all([retryNotice(), retryNotice()])).sort(), ['email', 'unchanged']);
  assert.equal(await retryNotice(), 'unchanged');
  assert.deepEqual(calls, [`book-published/${orderId}`, `book-published/${orderId}/${retryId}`]);
  assert.equal(row.publication_notice_state, 'sent');
});

test('a send accepted by the provider is never marked retryable when recording success fails', async () => {
  const { db, row } = fixture(undefined, { failSentUpdate: true });
  let calls = 0;
  const request = async () => { calls++; return { ok: true }; };
  await assert.rejects(notifyBookPublished(db, orderId, projectId, publicationId, { env, request }), /state write failed/);
  assert.equal(row.publication_notice_state, 'sending');
  const retry = { failedAttemptAt: row.publication_notice_attempted_at,
    actorId: userId, reason: '配信履歴で未達を確認' };
  assert.equal(await notifyBookPublished(db, orderId, projectId, publicationId, { env, request, retry }), 'unchanged');
  assert.equal(calls, 1);
});
