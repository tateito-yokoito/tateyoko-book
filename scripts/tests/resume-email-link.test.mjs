import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activeResumeEmailRetryTicket, canPrepareResumeEmailRetry, expiredResumeEmailDestination} from '../../src/lib/resumeEmailLink.js';

const origin = 'https://example.test';

test('returns to the same ordinary login route when the emailed link has expired or been used', () => {
  assert.equal(expiredResumeEmailDestination(origin + '/login#error=access_denied&error_code=otp_expired&error_description=Expired'), '/login');
  assert.equal(expiredResumeEmailDestination(origin + '/?app=1&error_code=otp_expired'), '/?app=1');
  assert.equal(expiredResumeEmailDestination(origin + '/app?beta=1#error_code=otp_expired'), '/app?beta=1');
  assert.equal(expiredResumeEmailDestination(origin + '/index.html?app=1#error_code=otp_expired'), '/?app=1');
  assert.equal(expiredResumeEmailDestination(origin + '/index.html#error_code=otp_expired'), '/app');
});

test('leaves successful sign-ins and other purpose-specific authentication routes alone', () => {
  for (const suffix of [
    '/login#access_token=value&refresh_token=value',
    '/login?code=value#error_code=otp_expired',
    '/login#error_code=identity_already_exists',
    '/login?return_trial=1#error_code=otp_expired',
    '/?token=value#error_code=otp_expired',
    '/app?family_invite=value#error_code=otp_expired',
    '/?entry=purchase#error_code=otp_expired',
    '/auth/confirm#error_code=otp_expired',
  ]) assert.equal(expiredResumeEmailDestination(origin + suffix), null, suffix);
});

test('carries the retry reference only through ordinary expired login callbacks', () => {
  const ticket = '45ca4a43-22ed-4cf1-9f83-6443ba921372.1900000000';
  assert.equal(activeResumeEmailRetryTicket(ticket, 1899999999999), ticket);
  assert.equal(activeResumeEmailRetryTicket(ticket, 1900000000000), null);
  assert.equal(activeResumeEmailRetryTicket('invalid'), null);
  assert.equal(expiredResumeEmailDestination(origin + '/app?email_retry=' + ticket + '&app=1#error_code=otp_expired'), '/app?app=1');
  assert.equal(expiredResumeEmailDestination(origin + '/login?email_retry=' + ticket + '#access_token=value'), null);
  assert.equal(canPrepareResumeEmailRetry(origin + '/app?beta=1'), true);
  assert.equal(canPrepareResumeEmailRetry(origin + '/login?return_trial=1'), false);
  assert.equal(canPrepareResumeEmailRetry(origin + '/login?purchase_handoff=value'), false);
});

test('only the verified recipient can reuse an existing session on expired email links', async () => {
  const { confirmResumeEmailSession } = await import('../../src/lib/resumeEmailLink.js');
  const ticket = '45ca4a43-22ed-4cf1-9f83-6443ba921372.' + (Math.floor(Date.now() / 1000) + 60);
  const session = { access_token:'test-session', user:{ id:'account-a' } };
  function client(status, sessions) {
    return {
      auth:{ getSession:async () => ({ data:{ session:sessions.shift() } }) },
      functions:{ async invoke(name, request) {
        assert.equal(name,'resume-email-retry');
        assert.deepEqual(request.body,{ action:'match_session', ticket });
        assert.equal(request.headers.Authorization,'Bearer test-session');
        return { data:{ status } };
      } },
    };
  }
  assert.equal(await confirmResumeEmailSession(client('same_account',[session,session]),ticket),true);
  assert.equal(await confirmResumeEmailSession(client('unavailable',[session]),ticket),false);
  assert.equal(await confirmResumeEmailSession(client('same_account',[null]),ticket),false);
  assert.equal(await confirmResumeEmailSession(client('same_account',[session,{user:{id:'account-b'}}]),ticket),false);
  assert.equal(await confirmResumeEmailSession(client('same_account',[session]),'expired'),false);
});
