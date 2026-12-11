import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const productionRemote = 'https://github.com/tateito-yokoito/tateyoko-book.git';
const lockRef = 'refs/tags/ops-production-release-lock';
const objectId = /^[0-9a-f]{40}$/;

function git(args, input) {
  const result = spawnSync('git', args, { encoding: 'utf8', input, timeout: 45000 });
  if (result.error) throw result.error;
  return result;
}

function checked(result) {
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Git command failed');
  return result.stdout.trim();
}

function remoteOwner(remote) {
  const output = checked(git(['ls-remote', '--refs', remote, lockRef]));
  if (!output) return null;
  const [id, ref] = output.split('\t');
  assert.ok(objectId.test(id) && ref === lockRef, 'Unexpected release lock reference');
  return id;
}

export function assertProductionReleaseLock() {
  const owner = process.env.PRODUCTION_RELEASE_LOCK_OWNER;
  assert.ok(objectId.test(owner ?? ''), 'Run the release through production-release-lock.mjs');
  assert.equal(remoteOwner(productionRemote), owner, 'This release no longer holds the production lock');
}

function release(remote, owner) {
  assert.ok(objectId.test(owner), 'The lock owner must be a complete object ID');
  assert.equal(remoteOwner(remote), owner, 'This process does not own the release lock');
  checked(git(['push', '--force-with-lease=' + lockRef + ':' + owner, remote, ':' + lockRef]));
  console.log('Production release lock released.');
}

async function run(remote, args) {
  const head = checked(git(['rev-parse', '--verify', 'HEAD^{commit}']));
  const tag = [
    'object ' + head,
    'type commit',
    'tag ops-production-release-lock',
    'tagger Tateyoko Release <ops@tateito-yokoito.jp> ' + Math.floor(Date.now() / 1000) + ' +0000',
    '',
    'Production release ' + randomUUID(),
    '',
  ].join('\n');
  const owner = checked(git(['mktag'], tag));
  for (;;) {
    const active = remoteOwner(remote);
    if (!active) {
      const result = git(['push', '--force-with-lease=' + lockRef + ':', remote, owner + ':' + lockRef]);
      const observed = remoteOwner(remote);
      if (observed === owner) break;
      if (!observed && result.status !== 0) checked(result);
      if (!observed) throw new Error('Release lock changed before ownership could be verified');
    }
    console.log('Another production release is active. Waiting before rechecking the remote lock.');
    await wait(5000);
  }

  console.log('Production release lock acquired: ' + owner);
  const child = spawn(args[0], args.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, PRODUCTION_RELEASE_LOCK_OWNER: owner },
  });
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => resolve(code ?? 1));
  });
  if (status !== 0) {
    console.error('Release did not complete. The lock is retained for rollback or deployment verification: ' + owner);
    process.exitCode = status;
    return;
  }
  release(remote, owner);
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const remote = process.env.PRODUCTION_RELEASE_LOCK_TEST_REMOTE ?? productionRemote;
  if (process.env.PRODUCTION_RELEASE_LOCK_TEST_REMOTE) {
    assert.ok(remote.startsWith('file:///'), 'Test lock overrides must use a local Git repository');
  }
  if (action === 'status' && args.length === 0) {
    console.log(remoteOwner(remote) ?? 'unlocked');
  } else if (action === 'release' && args.length === 1) {
    release(remote, args[0]);
  } else if (action === 'assert' && args.length === 0) {
    assertProductionReleaseLock();
  } else if (action === '--' && args.length > 0) {
    await run(remote, args);
  } else {
    throw new Error('Usage: production-release-lock.mjs status | assert | release <owner> | -- <command> [args...]');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
