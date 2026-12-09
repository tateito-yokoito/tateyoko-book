import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Every production candidate must contain the currently recorded deployment.
const record = JSON.parse(readFileSync(new URL('./production-source.json', import.meta.url), 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const args = process.argv.slice(2);
const verifyLive = args[0] === '--live';
const candidate = git('rev-parse', '--verify', args[verifyLive ? 1 : 0] || 'HEAD');

if (verifyLive) {
  const host = new URL(record.site).hostname;
  const live = JSON.parse(execFileSync(process.env.RELEASE_VERCEL_CLI || 'vercel', [
    'api', '/v13/deployments/' + host, '--scope', 'tateito-yokoito', '--raw', '--no-color'
  ], { encoding: 'utf8' }));
  assert.equal(live.target, 'production', 'The public site must resolve to a production deployment');
  assert.equal(live.id, record.vercelDeploymentId,
    'The live deployment differs from the source record. Recover and verify its source before building.');
  const metadata = live.meta || {};
  const liveSource = metadata.releaseGitSha || live.gitSource?.sha ||
    metadata.githubCommitSha || metadata.gitCommitSha;
  assert.equal(liveSource, record.sourceCommit, 'The live deployment does not identify the recorded commit');
  assert.ok(!['1', 'true'].includes(String(metadata.gitDirty)),
    'The live deployment used uncommitted source. Recover and verify those changes before building.');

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
const deployed = git('rev-parse', '--verify', record.sourceCommit);
const result = spawnSync('git', ['merge-base', '--is-ancestor', deployed, candidate], { encoding: 'utf8' });
assert.equal(result.status, 0,
  `Production-only source ${deployed} is missing from candidate ${candidate}. Stop deployment and integrate the live source first.`);
const changed = git('diff', '--name-status', `${deployed}...${candidate}`).split('\n').filter(Boolean);
console.log(JSON.stringify({ productionDeployment: record.vercelDeploymentId, deployedSource: deployed,
  candidate, changedFilesSinceDeployedSource: changed.length, productionOnlyCommits: 0 }));
