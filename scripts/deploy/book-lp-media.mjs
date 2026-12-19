import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const hashes = JSON.parse(fs.readFileSync(new URL('./book-lp-media.json',import.meta.url)));

// Keep family originals and exported media out of the repository.
// Rebuilds can reuse published assets only if they match the approved exports.
export async function resolveMedia(root, relative) {
  const local = path.join(root,'public',relative);
  if (!Object.hasOwn(hashes,relative)) return local;
  const source = process.env.BOOK_LP_MEDIA_DIR
    ? path.join(process.env.BOOK_LP_MEDIA_DIR,relative) : local;
  const exists = fs.existsSync(source);
  const data = exists ? fs.readFileSync(source)
    : Buffer.from(await (await fetch('https://www.tateito-yokoito.jp/'+relative,
        {signal:AbortSignal.timeout(30000),redirect:'error'})).arrayBuffer());
  const digest = createHash('sha256').update(data).digest('hex');
  if (digest !== hashes[relative]) throw new Error('Unverified BOOK media: '+relative);
  if (exists) return source;
  const cache = path.join(root,'output','book-lp-media',relative);
  fs.mkdirSync(path.dirname(cache),{recursive:true});
  fs.writeFileSync(cache,data);
  return cache;
}
