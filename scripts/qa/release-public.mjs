import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const record = JSON.parse(await readFile(
  new URL('../deploy/production-source.json', import.meta.url), 'utf8'));
const origin = 'https://www.tateito-yokoito.jp';
assert.equal(new URL(record.site).origin, origin);

const assets = ['main', 'entry', 'family', 'bookProduction']
  .filter(key => record[key + 'JsAsset'] || record[key + 'JsSha256']);
assert.ok(assets.includes('main'), '本番の主要アセットを台帳に記録してください。');

async function get(path) {
  const response = await fetch(new URL(path, origin), {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  return response;
}

const checks = [];
function check(name, run) {
  checks.push({ name, run });
}

for (const path of ['/', '/app', '/?app=1&entry=purchase', '/support-consultation/']) {
  check(path, async () => {
    const response = await get(path);
    assert.match(response.headers.get('content-type') || '', /^text\/html/i);
    const html = await response.text();
    if (path === '/') assert.ok(html.includes(record.mainJsAsset), 'HTMLのアセット参照が配備台帳と異なります。');
    return 'HTTP 200';
  });
}

const checkedAssets = new Map();
for (const key of assets) {
  const path = record[key + 'JsAsset'];
  const expected = record[key + 'JsSha256'];
  assert.match(path, /^assets\/[a-zA-Z0-9_.-]+\.js$/);
  assert.match(expected, /^[0-9a-f]{64}$/);
  if (checkedAssets.has(path)) {
    assert.equal(checkedAssets.get(path), expected, '同一ファイルに異なるハッシュが記録されています。');
    continue;
  }
  checkedAssets.set(path, expected);
  check(path, async () => {
    const response = await get('/' + path);
    const sha256 = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
    assert.equal(sha256, expected);
    return sha256;
  });
}

const contractVersion = record.bookPurchaseRelease?.contractVersion;
if (contractVersion) {
  for (const doc of ['terms', 'privacy', 'commerce', 'refunds']) {
    const path = '/legal/' + doc + '/';
    check(path, async () => {
      const response = await get(path);
      assert.match(response.headers.get('content-type') || '', /^text\/html/i);
      assert.ok((await response.text()).includes(contractVersion), '公開文書の契約版が台帳と異なります。');
      return contractVersion;
    });
  }
}

console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  environment: 'production-public-get',
  recordedDeployment: record.vercelDeploymentId,
  recordedSource: record.sourceCommit,
}));
for (const { name, run } of checks) {
  try {
    console.log(JSON.stringify({ status: 'pass', name, observed: await run() }));
  } catch (error) {
    process.exitCode = 1;
    console.error(JSON.stringify({ status: 'fail', name, error: error.message }));
  }
}
