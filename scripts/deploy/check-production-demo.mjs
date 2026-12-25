import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const site = 'https://www.tateito-yokoito.jp';
const stage = process.argv[2] || 'output/production-stage';
const digest = value => createHash('sha256').update(value).digest('hex');
const index = readFileSync(join(stage,'app-shell.html'));
const routes = ['/','/app','/demo'];

async function readLive(path) {
  const response = await fetch(new URL(path,site),{ redirect:'error',signal:AbortSignal.timeout(15000) });
  assert.ok(response.ok,`${path} returned HTTP ${response.status}`);
  assert.equal(response.headers.get('x-tateyoko-environment'),'production',`${path} is not on the production release`);
  return Buffer.from(await response.arrayBuffer());
}

await Promise.all(routes.map(async path => {
  assert.equal(digest(await readLive(path)),digest(path==='/'?readFileSync(join(stage,'home.html')):index),`${path} differs from the staged app entrypoint`);
}));

const html = index.toString('utf8');
const entry = html.match(/<script[^>]+type="module"[^>]+src="(\/assets\/[^"/]+\.js)"/)?.[1];
assert.ok(entry,'The staged app entrypoint has no module script');
const stagedApp = readFileSync(join(stage,entry.slice(1)),'utf8');
const assets = new Set([entry]);
for (const [,file] of html.matchAll(/href="(\/assets\/[^"/]+\.(?:js|css))"/g)) assets.add(file);
const demo = [...new Set(stagedApp.match(/FamilyPlaceApp-[\w-]+\.(?:js|css)/g))];
assert.ok(demo.some(file => file.endsWith('.js')),'The staged app has no family and demo bundle');
for (const file of demo) assets.add(`/assets/${file}`);

await Promise.all([...assets].map(async asset => {
  assert.equal(digest(await readLive(asset)),digest(readFileSync(join(stage,asset.slice(1)))),
    `${asset} differs from the staged build`);
}));
console.log(JSON.stringify({ site,routes,appEntry:entry,verifiedAssets:[...assets] }));
