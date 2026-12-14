import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bindGuestTrialToPurchase, claimGuestTrialForProject, guestTrialClaimRequested, guestTrialPurchaseUrl, pendingGuestTrialProject, guestTrialReturnUrl, preserveGuestTrialPurchaseContext,
} from '../../src/lib/guestTrialClaim.js';
import { buildStorySections } from '../../src/lib/storyPages.js';

const projectId = '11111111-1111-4111-8111-111111111111';
const token = 'a'.repeat(64);
const saved = JSON.stringify({ token, expiresAt: new Date(Date.now() + 86400000).toISOString() });
const values = new Map([['tateyoko:guest-trial:self:v1', saved]]);
const storage = { getItem: key => values.get(key) || null,
  setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };

test('purchase return keeps the guest capability out of the URL', () => {
  const url = guestTrialPurchaseUrl({ origin: 'https://example.test' });
  assert.equal(new URL(url).searchParams.get('entry'), 'purchase');
  assert.equal(guestTrialClaimRequested(new URL(url).search), true);
  assert.equal(url.includes(token), false);
});

test('selecting a product and returning across authentication keeps the original person scope', () => {
  const purchase = new URL(guestTrialPurchaseUrl({ origin: 'https://example.test' }, projectId));
  purchase.searchParams.set('purchase_review', '1');
  purchase.searchParams.set('purchase_handoff', token);
  const authReturn = new URL('https://example.test/?app=1&entry=purchase');
  preserveGuestTrialPurchaseContext(purchase.searchParams, authReturn.searchParams);
  for (const url of [purchase, authReturn]) {
    assert.equal(guestTrialClaimRequested(url.search), true);
    assert.equal(guestTrialReturnUrl(url.search), `/?guest_trial=1&person=${projectId}`);
    assert.ok(!guestTrialReturnUrl(url.search).includes(token));
  }
  assert.equal(guestTrialReturnUrl('?guest_trial_claim=1'), '/?guest_trial=1');
  assert.equal(guestTrialReturnUrl('?trial_person=invalid'), '/?guest_trial=1');
  const unrelated = new URLSearchParams();
  preserveGuestTrialPurchaseContext(`?trial_person=${projectId}`, unrelated);
  assert.equal(unrelated.size, 0);
});

test('the guest is bound before checkout and claimed only after purchase', async () => {
  const calls = [];
  const client = { functions: { invoke: async (name, input) => {
    calls.push({ name, input });
    return { data: input.body.action === 'bind'
      ? { status: 'bound', projectId } : { status: 'claimed', projectId, count: 3 }, error: null };
  } } };
  await bindGuestTrialToPurchase(client, projectId, storage);
  assert.equal(pendingGuestTrialProject(storage), projectId);
  const result = await claimGuestTrialForProject(client, projectId, storage);
  assert.equal(result.count, 3);
  assert.deepEqual(calls, [
    { name: 'claim-guest-trial', input: { body: { action: 'bind', sessionToken: token, handoffToken: null, projectId } } },
    { name: 'claim-guest-trial', input: { body: { sessionToken: token, handoffToken: null, projectId } } },
  ]);
  assert.equal(pendingGuestTrialProject(storage), null);
});

test('a missing local capability never calls the server', async () => {
  let called = false;
  const client = { functions: { invoke: async () => { called = true; } } };
  await assert.rejects(claimGuestTrialForProject(client, projectId,
    { getItem: () => null }), /記録が見つかりません/);
  assert.equal(called, false);
});

test('a rejected bind shows the server reason', async () => {
  const client = { functions: { invoke: async () => ({
    data: null,
    error: { context: { json: async () => ({ error: 'この体験を確認できません' }) } },
  }) } };
  await assert.rejects(bindGuestTrialToPurchase(client, projectId, storage),
    /この体験を確認できません/);
});

test('only the explicitly mapped first prompt becomes the formal childhood answer', () => {
  const questions = [
    { user_question_id: 'formal-1', question_id: 'TY_Q01', chapter: '幼い頃', theme_code: 'ty_theme_childhood', status: 'answered' },
    { user_question_id: 'guest-2', question_id: 'TY_TRIAL_CHILDHOOD02', onboarding_group: 'trial_experience', chapter: '幼い頃', status: 'answered' },
    { user_question_id: 'guest-3', question_id: 'TY_TRIAL_CHILDHOOD03', onboarding_group: 'trial_experience', chapter: '幼い頃', status: 'answered' },
  ];
  const answers = questions.map((question, index) => ({ id: `answer-${index}`, user_question_id: question.user_question_id }));
  const childhood = buildStorySections(questions, answers).find(section => section.chapterTitle === '幼い頃');
  assert.deepEqual(childhood.answers.map(answer => answer.id), ['answer-0', 'answer-1', 'answer-2']);
});

test('purchase from a person’s trial uses that trial when a separate HP trial exists', async () => {
  const { createPurchaseHandoff, savePendingGuestHandoff } = await import('../../src/lib/commercePurchaseHandoff.js');
  const { guestTrialSelfStorageKey } = await import('../../src/lib/guestTrialApi.js');
  const personId = projectId;
  const personToken = 'b'.repeat(64);
  const handoffToken = 'c'.repeat(64);
  const records = new Map([
    [guestTrialSelfStorageKey(), saved],
    [guestTrialSelfStorageKey(personId), JSON.stringify({ ...JSON.parse(saved), token: personToken })],
  ]);
  const local = {
    getItem: key => records.get(key),
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  };
  const url = new URL(guestTrialPurchaseUrl({ origin: 'https://example.test' }, personId));
  const selection = { edition: 'standard', purchaseFor: 'self', productionMethod: 'self_or_family' };
  const client = { functions: { invoke: async (_name, { body }) => {
    if (body.action === 'create') {
      assert.equal(body.guestSessionToken, personToken);
      return { data: { handoffToken } };
    }
    assert.equal(body.sessionToken, undefined);
    assert.equal(body.handoffToken, handoffToken);
    return { data: { status: 'bound', projectId } };
  } } };
  assert.equal(await createPurchaseHandoff(client, selection, true, local,
    url.searchParams.get('trial_person')), handoffToken);
  savePendingGuestHandoff(local, handoffToken);
  await bindGuestTrialToPurchase(client, projectId, local);
});

test('family trial returns to the same person’s save screen after login', async () => {
  const { guestTrialRingLoginUrl, guestTrialRingReturnUrl } = await import('../../src/lib/guestTrialApi.js');
  const login = new URL(guestTrialRingLoginUrl(projectId), 'https://example.test');
  assert.equal(login.searchParams.get('return_trial'), '1');
  assert.equal(guestTrialRingReturnUrl(login.search), `/?guest_trial=1&save=1&person=${projectId}`);
  assert.equal(guestTrialRingReturnUrl('?return_trial=1'), '/?guest_trial=1&save=1');
});
