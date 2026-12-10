import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const localEnv = {
  PATH: process.env.PATH,
  TMPDIR: process.env.TMPDIR,
  SystemRoot: process.env.SystemRoot,
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
  VITE_SUPABASE_ANON_KEY: 'qa-local-placeholder',
  VITE_GUEST_TRIAL_ENABLED: 'true',
  VITE_FAMILY_PLACE_ENABLED: 'true',
  VITE_COMMERCE_V2_ENABLED: 'true',
  VITE_VERSIONED_BOOK_SALES: 'true',
  VITE_BOOK_PRODUCTION_V2_ENABLED: 'true',
  VITE_BOOK_PDF_ENABLED: 'true',
};
for (const [key, value] of Object.entries(localEnv)) {
  if (value === undefined) delete localEnv[key];
}

const tests = [
  'guest-trial-api', 'guest-trial-claim', 'trial-written-retention',
  'canonical-purchase-url', 'commerce-purchase-intent', 'commerce-v2', 'commerce-v2-checkout-gate',
  'checkout-customer-email', 'checkout-return-navigation', 'checkout-return-url',
  'gift-purchase-intent', 'gift-purchase-mode', 'production-experience-guards',
  'delivery-entry', 'helper-private-access', 'admin-detail-summary',
  'answer-save-state', 'answer-text-draft', 'book-answer-photo-draft', 'video-draft-fallback',
  'book-home-phase', 'book-completion-role', 'book-family-access', 'book-publication-notice',
  'book-edition-adapter', 'book-edition', 'book-longform-layout', 'book-pagination',
  'book-photo-layout', 'book-photo-only-webbook', 'bookshelf-pending', 'unified-app-release',
  'family-onboarding-timeline', 'family-place-home', 'family-nenrin-book-stories',
  'family-tree-model', 'seasonal-memory', 'public-family-demo',
  'line-admin-history', 'line-delivery', 'line-webhook-handler', 'story-request-book',
  'origin-production',
];

const pglite = process.env.QA_PGLITE_PATH;
if (pglite) {
  if (!path.isAbsolute(pglite) || !existsSync(pglite)) {
    throw new Error('QA_PGLITE_PATH は PGlite のローカルエントリを絶対パスで指定してください。');
  }
  localEnv.QA_PGLITE_PATH = pglite;
  tests.push('account-impacts.sql', 'family-timeline-attachment-limit.sql', 'supporter-recording.sql');
} else {
  console.log('未実施: PGlite のローカルSQLテスト3ファイル（QA_PGLITE_PATH 未指定）');
}

if (process.argv.includes('--pdf-server')) {
  tests.push('book-pdf-server');
} else {
  console.log('未実施: 一時ポートを開くPDFサーバーテスト（--pdf-server 未指定）');
}

const build = spawnSync('npm', ['run', 'build'], { cwd: root, env: localEnv, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
const result = spawnSync(process.execPath, ['--test',
  ...tests.map(name => 'scripts/tests/' + name + '.test.mjs')], {
  cwd: root, env: localEnv, stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
