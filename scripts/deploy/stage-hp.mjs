import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// The public Git repository holds the approved manifest, not the family originals.
export function stageHp(outDir) {
  // Social crawlers fetch the absolute URL from the head before JS runs.
  fs.copyFileSync("public/og-share-20261009.jpg", path.join(outDir, "og-share-20261009.jpg"));
  const target = path.join(outDir, 'book-hp');
  const source = process.env.HP_V60_ASSET_DIR || 'public/book-hp/assets';
  const assets = JSON.parse(fs.readFileSync(new URL('./hp-v60-media.json', import.meta.url)));
  fs.mkdirSync(path.join(target, 'assets'), { recursive: true });
  for (const name of fs.readdirSync('public/book-hp')) {
    if (/^[\w-]+\.(html|css|js)$/.test(name)) fs.copyFileSync('public/book-hp/' + name, path.join(target, name));
  }
  for (const [name, digest] of Object.entries(assets)) {
    assert.equal(path.basename(name), name);
    const data = fs.readFileSync(path.join(source, name));
    assert.equal(createHash('sha256').update(data).digest('hex'), digest, name);
    fs.writeFileSync(path.join(target, 'assets', name), data);
  }
}
