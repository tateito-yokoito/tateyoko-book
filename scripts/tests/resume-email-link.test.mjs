import assert from 'node:assert/strict';
import {test} from 'node:test';
import {expiredResumeEmailDestination} from '../../src/lib/resumeEmailLink.js';

const origin = 'https://example.test';

test('returns to the same ordinary login route when the emailed link has expired or been used', () => {
  assert.equal(expiredResumeEmailDestination(origin + '/login#error=access_denied&error_code=otp_expired&error_description=Expired'), '/login');
  assert.equal(expiredResumeEmailDestination(origin + '/?app=1&error_code=otp_expired'), '/?app=1');
  assert.equal(expiredResumeEmailDestination(origin + '/app?beta=1#error_code=otp_expired'), '/app?beta=1');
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
