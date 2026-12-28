import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncCoverFaq } from '../standard-cover-faq.mjs';
import { STANDARD_REPRINT_COLORS as palette, LEGACY_STANDARD_IVORY, standardReprintsFromSettings } from '../../src/lib/bookReprints.js';

test('The static FAQ mirrors the editor palette and is safe to regenerate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'faq-'));
  try {
    const file = join(dir, 'index.html');
    const page = readFileSync('public/book-hp/index.html','utf8');
    writeFileSync(file, page.replace(/<!--standard-colors-->.*?<!--\/standard-colors-->/s,'<!--standard-colors-->old<!--/standard-colors-->'));
    syncCoverFaq(file);
    assert.equal(readFileSync(file,'utf8'),page);
    const faq = page.split('<!--standard-colors-->')[1].split('<!--/standard-colors-->')[0];
    assert.deepEqual([...faq.matchAll(/background:(#[a-f0-9]{6})/g)].map(m=>m[1]),palette.map(c=>c.swatch??c.value));
    for(const c of palette) assert.ok(faq.includes(c.label));
    assert.ok(!faq.includes(LEGACY_STANDARD_IVORY.label));
  } finally { rmSync(dir,{recursive:true}); }
});
test('Saved ivory orders keep their original color', () => {
  const color = LEGACY_STANDARD_IVORY.value;
  assert.deepEqual(standardReprintsFromSettings({[color]:2}),[{color,count:2}]);
});
