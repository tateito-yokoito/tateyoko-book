import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';

const lockScript = fileURLToPath(new URL('../deploy/production-release-lock.mjs', import.meta.url));

test('parallel releases wait, and a failure keeps its lock for reconciliation', { timeout: 25000 }, async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'production-release-lock-test-'));
  const remote = join(cwd, 'remote.git');
  const env = { ...process.env, PRODUCTION_RELEASE_LOCK_TEST_REMOTE: pathToFileURL(remote).href };
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  const invoke = (...args) => spawnSync(process.execPath, [lockScript, ...args], { cwd, env, encoding: 'utf8' });
  const childCommand = async (...args) => {
    const child = spawn(process.execPath, [lockScript, '--', process.execPath, '-e', ...args], { cwd, env });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    return { child, exit: once(child, 'exit'), output: () => output };
  };
  const waitFor = async predicate => {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (await predicate()) return;
      await wait(50);
    }
    assert.fail('Timed out waiting for the release lock');
  };
  const read = file => readFile(join(cwd, file), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  let first, second;
  try {
    git('init', '-q');
    git('init', '--bare', '-q', remote);
    git('-c', 'user.name=QA', '-c', 'user.email=qa@example.invalid', 'commit', '--allow-empty', '-qm', 'fixture');
    first = await childCommand("const fs=require('node:fs');fs.writeFileSync('order','first'); const timer=setInterval(()=>{if(fs.existsSync('finish'))clearInterval(timer)},50)");
    await waitFor(async () => await read('order') === 'first');
    second = await childCommand("const fs=require('node:fs');fs.appendFileSync('order',',second')");
    await waitFor(() => second.output().includes('Waiting before rechecking'));
    assert.equal(await read('order'), 'first');
    await writeFile(join(cwd, 'finish'), '');
    assert.equal((await first.exit)[0], 0, first.output());
    assert.equal((await second.exit)[0], 0, second.output());
    assert.equal(await read('order'), 'first,second');
    assert.equal(invoke('status').stdout.trim(), 'unlocked');

    assert.equal(invoke('--', process.execPath, '-e', 'process.exit(7)').status, 7);
    const owner = invoke('status').stdout.trim();
    assert.match(owner, /^[a-f0-9]{40}$/);
    assert.notEqual(invoke('release', '0'.repeat(40)).status, 0);
    assert.equal(invoke('status').stdout.trim(), owner);
    assert.equal(invoke('release', owner).status, 0);
    assert.equal(invoke('status').stdout.trim(), 'unlocked');
  } finally {
    first?.child.kill();
    second?.child.kill();
    await rm(cwd, { recursive: true, force: true });
  }
});
