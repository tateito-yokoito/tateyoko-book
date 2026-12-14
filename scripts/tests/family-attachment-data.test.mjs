import assert from 'node:assert/strict';
import test from 'node:test';
import { readFamilyAttachment } from '../../src/lib/familyAttachmentData.js';

test('concurrent attachment reads are deduplicated within the current account and just for the in-flight request', async () => {
  let account = 'first';
  const pending = [];
  const calls = [];
  const client = {
    auth:{ getSession:async () => ({ data:{ session:{ user:{ id:account }, access_token:account+'-jwt' } } }) },
    functions:{ invoke:(_name,args) => {
      calls.push(args);
      return new Promise(resolve => pending.push(resolve));
    } },
  };
  const first = readFamilyAttachment(client, 'person-record', 'item', 'person');
  const duplicate = readFamilyAttachment(client, 'person-record', 'item', 'person');
  await Promise.resolve();
  assert.equal(calls.length, 1);
  account = 'second';
  const other = readFamilyAttachment(client, 'person-record', 'item', 'person');
  await Promise.resolve();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(call => call.headers.Authorization), ['Bearer first-jwt','Bearer second-jwt']);
  const payload = { data:new Blob(['data']), response:{ headers:new Headers({'X-Media-Type':'image/png'}) } };
  pending[0](payload);
  pending[1](payload);
  assert.deepEqual((await Promise.all([first,duplicate,other])).map(blob=>blob.type), ['image/png','image/png','image/png']);
  const reopened = readFamilyAttachment(client, 'person-record', 'item', 'person');
  await Promise.resolve();
  assert.equal(calls.length, 3);
  pending[2](payload);
  await reopened;
});

test('attachments are not requested under a missing session', async () => {
  const client = {
    auth:{ getSession:async () => ({ data:{ session:null } }) },
    functions:{ invoke:() => assert.fail('no authenticated session') },
  };
  await assert.rejects(readFamilyAttachment(client, 'timeline', 'item'), /ログイン/);
});
