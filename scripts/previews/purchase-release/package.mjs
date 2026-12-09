import { cp, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] || '');
const dist = resolve(process.argv[3] || '');
if (!process.argv[2] || !process.argv[3] || root === dist) {
  throw new Error('Usage: node package.mjs <temporary deployment directory> <TEST vite dist>');
}
const output = resolve(root, '.vercel/output');
const func = resolve(output, 'functions/api/test-purchase.func');
await mkdir(func, { recursive: true });
await cp(dist, resolve(output, 'static'), { recursive: true });
await cp(new URL('./relay.cjs', import.meta.url), resolve(func, 'index.cjs'));
await writeFile(resolve(func, '.vc-config.json'), JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.cjs', launcherType: 'Nodejs', maxDuration: 20,
}));
await writeFile(resolve(output, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/.*$', headers: { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer' }, continue: true },
    { handle: 'filesystem' },
    { src: '^/(app|login|demo)/?$', dest: '/index.html' },
  ],
}));
