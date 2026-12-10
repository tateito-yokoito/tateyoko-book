import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Every production candidate must contain the currently recorded deployment.
const record = JSON.parse(readFileSync(new URL('./production-source.json', import.meta.url), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const args = process.argv.slice(2);
const verifyLive = args[0] === '--live';
const candidate = git('rev-parse', '--verify', args[verifyLive ? 1 : 0] || 'HEAD');

let recovery;
if (verifyLive) {
  const host = new URL(record.site).hostname;
  const deployment = id => JSON.parse(execFileSync(process.env.RELEASE_VERCEL_CLI || 'vercel', [
    'api', '/v13/deployments/' + id, '--scope', 'tateito-yokoito', '--raw', '--no-color'
  ], { encoding: 'utf8' }));
  const live = deployment(host);
  assert.equal(live.target, 'production', 'The public site must resolve to a production deployment');
  const metadata = live.meta || {};
  const liveSource = metadata.releaseGitSha || live.gitSource?.sha ||
    metadata.githubCommitSha || metadata.gitCommitSha;
  const recoveryRequested = process.env.RELEASE_RECOVERY_DEPLOYMENT === live.id;
  if (recoveryRequested && (live.id !== record.vercelDeploymentId || !liveSource)) {
    recovery = JSON.parse(readFileSync(new URL('./production-recovery.json', import.meta.url), 'utf8'));
    assert.equal(live.id, recovery.previousDeploymentId, 'The public deployment changed after recovery verification');
    assert.equal(live.projectId, 'prj_WZM2OzVMdtm4x6VbwWLeISqMzjM4', 'Unexpected production project');
    const tested = deployment(recovery.testDeploymentId);
    assert.equal(tested.projectId, 'prj_sPwDR1BfQBpYUQAgu1ElFlU4QeCX', 'Recovery evidence must use the TEST project');
    assert.equal(tested.readyState, 'READY', 'The verified TEST deployment is unavailable');
    assert.equal(tested.meta?.releaseGitSha, recovery.verifiedCandidate, 'The TEST deployment must identify the verified commit');
    const allowed = new Set([
      'scripts/deploy/check-production-source.mjs',
      'scripts/deploy/production-recovery.json',
      'docs/production-release-procedure.md',
    ]);
    for (const file of git('diff', '--name-only', recovery.verifiedCandidate, candidate).split('\n').filter(Boolean)) {
      assert.ok(allowed.has(file), `Revalidate application changes after TEST: ${file}`);
    }
    const liveAssets = Object.entries(recovery.liveAssets);
    assert.ok(liveAssets.length, 'Recovery requires measured live assets');
    if (live.id === record.vercelDeploymentId) {
      for (const key of ['entryJs', 'familyJs', 'bookProductionJs', 'familyTreePcWidthCss']) {
        const asset = record[key + 'Asset'];
        if (asset) assert.equal(recovery.liveAssets[asset], record[key + 'Sha256'],
          'The recovery record must cover the recorded live asset ' + asset);
      }
    }
    for (const [asset, expected] of liveAssets) {
      const url = new URL(asset, record.site);
      assert.equal(url.hostname, host, 'Inconsistent live asset host');
      const reply = await fetch(url, {redirect:'error',cache:'no-store'});
      assert.ok(reply.ok, `Cannot verify live asset: ${asset}`);
      const hash = createHash('sha256').update(Buffer.from(await reply.arrayBuffer())).digest('hex');
      assert.equal(hash, expected, `Live asset changed after recovery verification: ${asset}`);
    }
  } else {
    assert.equal(live.id, record.vercelDeploymentId,
      'The live deployment differs from the source record. Recover and verify its source before building.');
    assert.equal(liveSource, record.sourceCommit, 'The live deployment does not identify the recorded commit');
    assert.ok(!['1', 'true'].includes(String(metadata.gitDirty)),
      'The live deployment used uncommitted source. Recover and verify those changes before building.');
  }

  assert.equal(candidate, git('rev-parse', 'HEAD'), 'Build from the candidate checkout');
  assert.equal(git('status', '--porcelain=1', '--untracked-files=all'), '',
    'Commit all release inputs and build from a clean checkout');
  const remoteRef = process.env.RELEASE_GITHUB_REF;
  assert.ok(remoteRef?.startsWith('refs/heads/') || remoteRef?.startsWith('refs/tags/'),
    'Set RELEASE_GITHUB_REF to the full GitHub branch or tag ref for this candidate');
  git('check-ref-format', remoteRef);
  const refs = git('ls-remote', '--exit-code', 'https://github.com/tateito-yokoito/tateyoko-book.git',
    remoteRef, remoteRef + '^{}').split('\n').map(line => line.split('\t'));
  const published = new Map(refs.map(([sha, ref]) => [ref, sha]));
  assert.equal(published.get(remoteRef + '^{}') || published.get(remoteRef), candidate,
    'The GitHub release ref must point to the exact candidate commit');
}
const deployed = git('rev-parse', '--verify', recovery?.verifiedCandidate || record.sourceCommit);
const result = spawnSync('git', ['merge-base', '--is-ancestor', deployed, candidate], { encoding: 'utf8' });
assert.equal(result.status, 0,
  `Production-only source ${deployed} is missing from candidate ${candidate}. Stop deployment and integrate the live source first.`);
const changed = git('diff', '--name-status', `${deployed}...${candidate}`).split('\n').filter(Boolean);
console.log(JSON.stringify({ productionDeployment: recovery?.previousDeploymentId || record.vercelDeploymentId,
  deployedSource: recovery ? null : deployed, verifiedRecoveryCandidate: recovery?.verifiedCandidate,
  candidate, changedFilesSinceVerifiedSource: changed.length }));
