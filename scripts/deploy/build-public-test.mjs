// Generates a static-only artifact. Never deploys, sends notifications or pays.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {build} from 'vite';
import {assertPublicTestEnvironment,TEST_SUPABASE_URL} from '../../src/lib/publicTestSafety.js';
const ref='zpswxefgfabzvxdbtyvq';
const vercelProject={projectId:'prj_sPwDR1BfQBpYUQAgu1ElFlU4QeCX',orgId:'team_027fdPcnI7A33ybpJtw7Db4D',projectName:'tateyoko-book-test'};
assert.equal(process.env.QA_RELEASE_TEST_REF,ref);
const cli=process.env.QA_SUPABASE_CLI;
const raw=cli?execFileSync(cli,['projects','api-keys','--project-ref',ref,'--output','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}):null;
const anon=raw?JSON.parse(raw.slice(raw.indexOf('['))).find(k=>k.name==='anon').api_key:process.env.QA_SUPABASE_ANON_KEY;
assert.ok(anon,'TEST anon key is required');
const recoveryReview=process.env.QA_FAMILY_RECOVERY_PARITY==='true';
const settings={
 VITE_INTERVIEW_MAC_ENABLED:String(process.env.RELEASE_INTERVIEW_MAC_ENABLED==='true'),
 VITE_PUBLIC_TEST_MODE:'true',VITE_SUPABASE_URL:TEST_SUPABASE_URL,VITE_SUPABASE_ANON_KEY:anon,
 VITE_EXPERIENCE_V2_TEST_ONLY:'true',VITE_EXPERIENCE_V2_ENABLED:'true',
 VITE_TRIAL_CONVERSION_ENABLED:'true',VITE_EXPERIENCE_NOTIFICATIONS_ENABLED:'false',
 VITE_COMMERCE_V2_ENABLED:'true',
 VITE_LINE_AUTH_ENABLED:'true',
 VITE_GUEST_TRIAL_ENABLED:'true',
 VITE_BOOK_CURRICULUM_ENABLED:String(process.env.QA_BOOK_CURRICULUM_ENABLED==='true'),
 VITE_FAMILY_CONNECTION_TEST:'true',
 VITE_TREE_UNION_SCHEMA:String(process.env.QA_TREE_UNION_SCHEMA!=='false'),
 VITE_FAMILY_PLACE_ENABLED:'true',
 ...(recoveryReview ? {
  VITE_RECOVERY_ADMIN_TEST:'true',
  VITE_FAMILY_RECORDS_ENABLED:'true',
  VITE_FAMILY_SHARING_ENABLED:'true',
  VITE_BOOK_NENRIN_SHARING_ENABLED:'true',
  VITE_VERSIONED_BOOK_SALES:'true',
  VITE_BOOK_VERSIONED_REFUNDS_ENABLED:'true',
  VITE_LEGAL_PAGES_PUBLISHED:'true',
 } : {}),
 VITE_FAMILY_PURCHASE_TEST_MODE:process.env.QA_FAMILY_PURCHASE_TEST === 'true' ? 'true' : 'false',
 VITE_BOOK_PDF_ENABLED:'true',VITE_BOOK_PRODUCTION_V2_ENABLED:'true'
};
assertPublicTestEnvironment(settings);
// Do not import a developer's .env.local or leak ambient VITE values.
for(const key of Object.keys(process.env))if(key.startsWith('VITE_'))delete process.env[key];
Object.assign(process.env,settings);
if(process.env.QA_FAMILY_HOME_REVIEW==='true')process.env.RELEASE_FAMILY_HOME_REVIEW='true';
const root=process.cwd(),outDir=process.env.QA_PUBLIC_TEST_OUTDIR||path.join(root,'output/family-test-stage');
const filesUnder=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?filesUnder(path.join(dir,e.name)):[path.join(dir,e.name)]);
const sourceText=filesUnder(path.join(root,'src')).filter(p=>/\.(jsx?|css)$/.test(p)).map(p=>fs.readFileSync(p,'utf8')).join('\n')+fs.readFileSync('index.html','utf8');
await build({envDir:false,build:{outDir,emptyOutDir:true,sourcemap:false},publicDir:false,plugins:[{
 name:'public-test-noindex',resolveId(id){if(id==='/assets/product-comparison-media.js')return path.join(root,'public/assets/product-comparison-media.js');},transformIndexHtml(html){return html
  .replace('<head>','<head>\n<meta name="robots" content="noindex,nofollow,noarchive" />\n<meta name="application-environment" content="test" />')
  .replace('</head>','<link rel="manifest" href="/pwa/manifest.webmanifest"/><link rel="apple-touch-icon" href="/pwa/icon-180.png"/><meta name="apple-mobile-web-app-capable" content="yes"/><meta name="apple-mobile-web-app-title" content="たて糸♾️よこ糸"/></head>')
  .replace('<title>','<title>TEST｜')
  .replace(/<link rel="canonical"[^>]+>/,'')
  .replace(/<meta property="og:url"[^>]+>/,'');}
}]});
// Copy only public assets referenced by application source, not unused candidate
// images, development previews, reports, source files or private QA sessions.
const assets=new Set([...sourceText.matchAll(/["'`]\/(?:site\/)?[A-Za-z0-9_.\/-]+\.(?:png|jpe?g|svg|webp|wav|mp3|mp4)["'`]/g)].map(m=>m[0].slice(2,-1)));
const {resolveMedia} = await import('./book-lp-media.mjs');
for(const relative of assets){
 const source=await resolveMedia(root,relative);assert.ok(fs.existsSync(source),`Missing public asset: ${relative}`);
 const dest=path.join(outDir,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
if(process.env.QA_FAMILY_HOME_REVIEW==='true'){
 const relative='docs/product/design-references/family-power-v1.0-approved-10-screens.png';
 const dest=path.join(outDir,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,relative),dest);
 fs.copyFileSync(path.join(root,'scripts/previews/family-home-responsive/index.html'),path.join(outDir,'family-home-responsive.html'));
}
// The test build disables Vite's full publicDir copy. Keep only scripts and
// styles explicitly used by index.html so the app and landing page still work.
const entryAssets=new Set([...fs.readFileSync('index.html','utf8').matchAll(/(?:src|href)="\/([^"?#]+\.(?:css|js))"/g)].map(m=>m[1]));
for(const relative of entryAssets){
 const source=path.join(root,'public',relative);assert.ok(fs.existsSync(source),`Missing entry asset: ${relative}`);
 const dest=path.join(outDir,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
// The live HP embeds its existing product section. Keep the same public files
// in the TEST artifact so both HP purchase buttons can be exercised there.
for(const relative of [
 'product-section-nov8-after.html','product-section-nov8-preview.css',
 'product-section-nov8-refined.css','product-section-nov8-pc-balance.css',
 'support-consultation-inline.css','assets/product-comparison-media.js',
 'assets/product-comparison-media.css','assets/product-plan-comparison-fallback.jpg',
 'assets/product-plan-comparison.mp4',
 'assets/book-webbook-cover-shared-scene-20261024.png'
]){
 const source=path.join(root,'public',relative);assert.ok(fs.existsSync(source),`Missing landing product asset: ${relative}`);
 const dest=path.join(outDir,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
const config=JSON.parse(fs.readFileSync('scripts/deploy/public-test.vercel.json','utf8'));
for(const route of config.headers||[])for(const header of route.headers||[]){
 if(header.key==='Content-Security-Policy')header.value=header.value.replace("frame-ancestors 'none'","frame-ancestors 'self'");
}
fs.writeFileSync(path.join(outDir,'vercel.json'),JSON.stringify(config,null,2));
fs.cpSync('public/pwa',path.join(outDir,'pwa'),{recursive:true});
const workerSource = fs.readFileSync(path.join(root,'public/pwa-sw.js'),'utf8');
fs.writeFileSync(path.join(outDir,'pwa-sw.js'), workerSource
  .replace('wquxjeqkumossjxehdop|zpswxefgfabzvxdbtyvq',ref));
// Keep the phone-size desktop frame and direct phone entry for owner review.
fs.copyFileSync('family-place-mobile.html',path.join(outDir,'family-place-mobile.html'));
fs.copyFileSync('public/family-place-mobile-redirect.js',path.join(outDir,'family-place-mobile-redirect.js'));
// Build the same CTA component with TEST's purchase destination. The checked-in
// production overlay is not reused for the TEST deployment.
await build({configFile:'vite.postcta-overlay.config.js',envDir:false,
 build:{outDir:path.join(outDir,'assets'),emptyOutDir:false}});
// The overlay copies public files into assets. Only the configured root worker is served.
fs.rmSync(path.join(outDir,'assets/pwa-sw.js'),{force:true});
if(process.env.QA_TREE_UNION_SAMPLE==='true'){
 const {buildSync}=await import('esbuild');
 buildSync({entryPoints:['scripts/previews/tree-union-view.jsx'],bundle:true,external:['/previews/*'],
  outfile:path.join(outDir,'union-sample.js'),minify:true,define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}});
 fs.appendFileSync(path.join(outDir,'union-sample.css'),fs.readFileSync('scripts/previews/tree-union-view.css'));
 fs.writeFileSync(path.join(outDir,'union-sample.html'),'<html lang="ja"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>婚姻関係の比較｜TEST</title><link rel="stylesheet" href="/union-sample.css"><div id="root"></div><script src="/union-sample.js"></script></html>');
}
await import('./stage-hp.mjs').then(m=>m.stageHp(outDir));
const {stagePublicHome}=await import('./public-home.mjs');
stagePublicHome(outDir,config);
const files=filesUnder(outDir);
assert.equal(files.some(p=>/AdminReview.*\.js$/.test(p)),recoveryReview);
assert.ok(files.every(p=>!/(?:private|\.env|sourcemap|\.map$)/i.test(path.relative(outDir,p))));
if(recoveryReview){
 const {writeDraftLegalPages}=await import('./render-legal-documents.mjs');
 writeDraftLegalPages(outDir,{publishOn:'2026-12-10',versioned:true,purchaseConditionsVersion:'book-2026-12-r2',review:true});
}
const code=files.filter(p=>/\.(js|html|json)$/.test(p)).map(p=>fs.readFileSync(p,'utf8')).join('\n');
assert.ok(!code.includes('wquxjeqkumossjxehdop'),'Production ref included');
assert.ok(!/(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|sb_secret_[A-Za-z0-9]/.test(code),'Server key included');
for(const jwt of code.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)||[]){
 const claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString());assert.equal(claims.role,'anon');assert.equal(claims.ref,ref);
}
assert.ok(fs.readFileSync(path.join(outDir,'app-shell.html'),'utf8').includes('noindex'));
const report={ref,files:files.length,bytes:files.reduce((n,p)=>n+fs.statSync(p).size,0),adminBundle:recoveryReview,sourceMaps:false,productionRef:false,noindex:true,deployed:false};
fs.writeFileSync('output/family-test-build-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
// Vite clears the output folder. Restore the exact pre-existing test project
// linkage after counting deployment files so `vercel deploy` cannot create a
// different project when the build is repeated.
fs.mkdirSync(path.join(outDir,'.vercel'),{recursive:true});
fs.writeFileSync(path.join(outDir,'.vercel/project.json'),JSON.stringify(vercelProject));
