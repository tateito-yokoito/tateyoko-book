import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const [downloadRoot, candidateRoot] = process.argv.slice(2);
assert.ok(downloadRoot && candidateRoot,
  'Usage: node scripts/qa/check-book-release-edges.mjs <download-root> <candidate-root>');

const expectedChanges = new Map([
  ['book-production-worker/index.ts', [['縦糸横糸', 2]]],
  ['book-ops/index.ts', []],
  ['_shared/bookPublicationNotice.js', [['縦糸∞横糸', 2], ['縦糸横糸', 2]]],
]);
const digest = value => createHash('sha256').update(value).digest('hex');
for (const [relativePath, replacements] of expectedChanges) {
  const sourcePath = path.join('supabase', 'functions', relativePath);
  const live = readFileSync(path.join(downloadRoot, sourcePath), 'utf8');
  const candidate = readFileSync(path.join(candidateRoot, sourcePath), 'utf8');
  let expected = live;
  for (const [oldBrand, count] of replacements) {
    const occurrences = expected.split(oldBrand).length - 1;
    assert.equal(occurrences, count, sourcePath + ' changed. Download the active source again and review the allowed replacements.');
    expected = expected.replaceAll(oldBrand, 'たて糸♾️よこ糸');
  }
  assert.equal(digest(candidate), digest(expected), sourcePath + ' has a difference outside the approved brand replacements.');
  console.log(JSON.stringify({ sourcePath, activeSha256: digest(live), candidateSha256: digest(candidate) }));
}
