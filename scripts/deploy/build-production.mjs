// Explicit production artifact: no ambient .env, credentials or review fixtures.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build} from 'vite';
import {writeDraftLegalPages} from './render-legal-documents.mjs';
execFileSync('node',['scripts/deploy/check-production-source.mjs', '--live'],{stdio:'inherit'});
execFileSync('node',['--test',
 'scripts/tests/answer-text-draft.test.mjs',
 'scripts/tests/trial-written-retention.test.mjs',
 'scripts/tests/story-request-composer-progress.test.mjs',
 'scripts/tests/story-request-book.test.mjs',
 'scripts/tests/theme-extra-selection.test.mjs'],{stdio:'inherit'});
execFileSync('npm',['run','test:family-demo'],{stdio:'inherit'});
const ref='wquxjeqkumossjxehdop';
assert.equal(process.env.RELEASE_PRODUCTION_REF,ref);
const enableBookProduction=process.env.RELEASE_ENABLE_BOOK_V2==='true';
const webBookPreview=process.env.RELEASE_WEB_BOOK_PREVIEW==='true';
const legalPublishOn=process.env.RELEASE_LEGAL_PUBLISH_ON;
assert.ok(legalPublishOn,'The approved public legal pages are required in production');
assert.equal(process.env.RELEASE_ENABLE_FAMILY_RECORDS,'true','Production requires family records');
assert.equal(process.env.RELEASE_ENABLE_FAMILY_SHARING,'true','Production requires family sharing');
const newSales=process.env.RELEASE_ENABLE_VERSIONED_BOOK_SALES==='true';
if(newSales)assert.ok(legalPublishOn,'New BOOK sales require published legal pages');
const individualApplicationEnabled=process.env.RELEASE_INDIVIDUAL_APPLICATION_ENABLED==='true';
const individualActivation=process.env.RELEASE_ENABLE_INDIVIDUAL_BANK_ACTIVATION==='true';
const guestCheckout=process.env.RELEASE_ENABLE_HP_GUEST_CHECKOUT==='true';
if(individualActivation || guestCheckout)assert.ok(individualApplicationEnabled && newSales,
 'Bank activation requires the application and the new purchase conditions');
if(individualApplicationEnabled)assert.ok(legalPublishOn,'The individual application requires published legal pages');
const cli=process.env.QA_SUPABASE_CLI;
const raw=cli?execFileSync(cli,['projects','api-keys','--project-ref',ref,'--output','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}):null;
const anon=raw?JSON.parse(raw.slice(raw.indexOf('['))).find(k=>k.name==='anon')?.api_key:process.env.RELEASE_SUPABASE_ANON_KEY;
assert.ok(anon,'Production anon key is required');
process.env.RELEASE_EXCLUDE_REVIEW_ENTRY='true';
for(const key of Object.keys(process.env))if(key.startsWith('VITE_'))delete process.env[key];
Object.assign(process.env,{
 VITE_INTERVIEW_MAC_ENABLED:String(process.env.RELEASE_INTERVIEW_MAC_ENABLED==='true'),
 VITE_PUBLIC_TEST_MODE:'false',VITE_SUPABASE_URL:`https://${ref}.supabase.co`,VITE_SUPABASE_ANON_KEY:anon,
 VITE_LEGAL_PAGES_PUBLISHED:String(Boolean(legalPublishOn)),
 VITE_VERSIONED_BOOK_SALES:String(newSales),
 VITE_INDIVIDUAL_APPLICATION_ENABLED:String(individualApplicationEnabled),
 VITE_INDIVIDUAL_BANK_ACTIVATION:String(individualActivation),
 VITE_HP_GUEST_CHECKOUT:String(guestCheckout),
 VITE_BOOK_VERSIONED_REFUNDS_ENABLED:String(process.env.RELEASE_ENABLE_BOOK_VERSIONED_REFUNDS==='true'),
 VITE_EXPERIENCE_V2_TEST_ONLY:'false',VITE_EXPERIENCE_V2_ENABLED:'true',VITE_TRIAL_CONVERSION_ENABLED:'true',
 VITE_COMMERCE_V2_ENABLED:'true',VITE_GUEST_TRIAL_ENABLED:'true',
 VITE_BOOK_CURRICULUM_ENABLED:String(process.env.RELEASE_BOOK_CURRICULUM_ENABLED==='true'),
 VITE_EXPERIENCE_NOTIFICATIONS_ENABLED:'true',
 VITE_LINE_AUTH_ENABLED:'true',VITE_FREE_TRIAL_RETENTION_ENABLED:'true',
 VITE_FAMILY_PLACE_ENABLED:'true',
 VITE_TREE_UNION_SCHEMA:'true',
 VITE_FAMILY_RECORDS_ENABLED:String(process.env.RELEASE_ENABLE_FAMILY_RECORDS==='true'),
 VITE_FAMILY_SHARING_ENABLED:String(process.env.RELEASE_ENABLE_FAMILY_SHARING==='true'),
 VITE_BOOK_NENRIN_SHARING_ENABLED:String(process.env.RELEASE_ENABLE_BOOK_NENRIN_SHARING==='true'),
 VITE_BOOK_PRODUCTION_V2_ENABLED:String(enableBookProduction),
 VITE_BOOK_PDF_ENABLED:String(enableBookProduction)
});
const root=process.cwd(),outDir=path.join(root,'output/production-stage');
const filesUnder=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?filesUnder(path.join(dir,e.name)):[path.join(dir,e.name)]);
const sources=filesUnder(path.join(root,'src')).filter(p=>/\.(jsx?|css)$/.test(p));
const text=sources.map(p=>fs.readFileSync(p,'utf8')).join('\n')+fs.readFileSync('index.html','utf8');
// HP media must use complete /site/... URLs. The asset collector below cannot
// see paths assembled from a directory prefix and a filename.
for(const source of sources.filter(p=>p.includes(`${path.sep}landing${path.sep}`)||p.endsWith(`${path.sep}LandingPage.jsx`))){
 const content=fs.readFileSync(source,'utf8');
 assert.doesNotMatch(content,/\b(?:const|let|var)\s+\w+\s*=\s*['"`]\/site\/[A-Za-z0-9_.\/-]+\/['"`]\s*;/,
  `Use complete /site/... media URLs in ${path.relative(root,source)}`);
 assert.doesNotMatch(content,/<img\b[^>]*\bsrc=\{[^}]*\+[^}]*\}/,
  `Use complete /site/... image URLs in ${path.relative(root,source)}`);
}
await build({envDir:false,build:{outDir,emptyOutDir:true,sourcemap:false},publicDir:false,plugins:[{
 name:'release-public-module',resolveId(id){if(id==='/assets/product-comparison-media.js')return path.join(root,'public/assets/product-comparison-media.js');}
}]});
const {verifyAnswerExperienceRelease}=await import('../tests/answer-experience-release.mjs');
verifyAnswerExperienceRelease(root,outDir);
const assets=new Set([...text.matchAll(/["'`]\/(?:site\/)?[A-Za-z0-9_.\/-]+\.(?:png|jpe?g|svg|webp|wav|mp3|mp4)["'`]/g)].map(m=>m[0].slice(2,-1)));
const {resolveMedia} = await import('./book-lp-media.mjs');
for(const relative of assets){
 const source=await resolveMedia(root,relative);assert.ok(fs.existsSync(source),`Missing asset ${relative}`);
 const dest=path.join(outDir,relative);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
// Vite's publicDir is disabled to keep private and unused candidate assets out
// of the release. The landing shell still loads these small, explicitly public
// scripts/styles, and its book sample loads media from public/assets.
for (const relative of [...fs.readFileSync('index.html','utf8').matchAll(/(?:src|href)="\/([^"?#]+\.(?:css|js))"/g)].map(match=>match[1])) {
 const source=path.join(root,'public',relative);
 assert.ok(fs.existsSync(source),`Missing entry asset ${relative}`);
 const dest=path.join(outDir,relative);
 fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
}
fs.cpSync(path.join(root,'public/assets'),path.join(outDir,'assets'),{recursive:true,force:false});
fs.cpSync(path.join(root,'public/pwa'),path.join(outDir,'pwa'),{recursive:true});
const workerSource = fs.readFileSync(path.join(root,'public/pwa-sw.js'),'utf8');
fs.writeFileSync(path.join(outDir,'pwa-sw.js'), workerSource
  .replace('wquxjeqkumossjxehdop|zpswxefgfabzvxdbtyvq',ref));
// Compile the shared post-CTA component for this production environment rather
// than copying a previously built TEST artifact.
await build({configFile:'vite.postcta-overlay.config.js',envDir:false,
 build:{outDir:path.join(outDir,'assets'),emptyOutDir:false}});
// The overlay copies public files into assets. Only the configured root worker is served.
fs.rmSync(path.join(outDir,'assets/pwa-sw.js'),{force:true});
// The landing page embeds this existing product information section. Include
// only its explicit dependencies; publicDir remains disabled for the release.
for(const relative of ['product-section-nov8-after.html','product-section-nov8-preview.css','product-section-nov8-refined.css','product-section-nov8-pc-balance.css','support-consultation-inline.css']){
 const source=path.join(root,'public',relative);
 assert.ok(fs.existsSync(source),`Missing landing product asset ${relative}`);
 if(relative==='product-section-nov8-after.html'){
  const html=fs.readFileSync(source,'utf8')
   .replace('<title>今回案｜商品・価格セクション比較</title>','<title>商品と価格｜たて糸♾️よこ糸</title>')
   .replace('<body class="refined">','<body class="refined embedded">')
   .replace(/<script>\s*if\(new URLSearchParams\(location.search\).has\('embedded'\)\)document.body.classList.add\('embedded'\);\s*<\/script>/,'');
  fs.writeFileSync(path.join(outDir,relative),html);
 }else fs.copyFileSync(source,path.join(outDir,relative));
}
// JSON imports and prebuilt public scripts can introduce image paths that the
// source-only collection above cannot see. Resolve every literal media path in
// the compiled release and fail before deploy when its source is absent.
for(const compiled of filesUnder(outDir).filter(p=>/\.(?:html|js|css)$/.test(p))){
 const content=fs.readFileSync(compiled,'utf8');
 for(const [url] of content.matchAll(/\/(?:site|assets|pwa)\/[A-Za-z0-9_.\/-]+\.(?:png|jpe?g|svg|webp|wav|mp3|mp4|webmanifest)/g)){
  const relative=url.slice(1),dest=path.join(outDir,relative);
  if(fs.existsSync(dest))continue;
  const source=path.join(root,'public',relative);
  assert.ok(fs.existsSync(source),`Missing compiled asset ${relative}`);
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
 }
}
const config=JSON.parse(fs.readFileSync('scripts/deploy/public-test.vercel.json','utf8').replaceAll('zpswxefgfabzvxdbtyvq',ref));
if(legalPublishOn)writeDraftLegalPages(outDir,{publishOn:legalPublishOn,versioned:newSales,
 purchaseConditionsVersion:process.env.RELEASE_BOOK_PURCHASE_CONDITIONS_VERSION});
config.rewrites=JSON.parse(fs.readFileSync('vercel.json','utf8')).rewrites;
assert.equal(config.rewrites.find(route=>route.source==='/demo')?.destination,'/index.html',
 'The public demo must use the production app entrypoint');
assert.ok(['demo.html','demo/index.html'].every(file=>!fs.existsSync(path.join(outDir,file))),
 'A static demo page would shadow the shared app entrypoint');
for(const route of config.headers||[])for(const header of route.headers||[]){
 if(header.key==='X-Tateyoko-Environment')header.value=webBookPreview?'preview':'production';
 if(header.key==='Content-Security-Policy')header.value=header.value.replace("frame-ancestors 'none'","frame-ancestors 'self'");
}
// Publish only the public homepage. The shared React entry also serves
// private, query-based routes, which must retain their robots exclusion.
await import('./stage-hp.mjs').then(m=>m.stageHp(outDir));
for(const name of ['index.html','book-hp/index.html']){
 const file=path.join(outDir,name);
 const html=fs.readFileSync(file,'utf8').replace(/<meta name="robots" content="noindex,\s*nofollow"\s*\/?>/,'<meta name="robots" content="index, follow">');
 assert.ok(html.includes('content="index, follow"'));
 fs.writeFileSync(file,html);
}
const all=config.headers.find(rule=>rule.source==='/(.*)');
const robots=all.headers.filter(h=>h.key==='X-Robots-Tag');
assert.equal(robots.length,1);
all.headers=all.headers.filter(h=>h.key!=='X-Robots-Tag');
config.headers.push({source:'/((?!book-hp/index\\.html$).+)',headers:robots});
const gaId=process.env.RELEASE_HP_GA4_ID;
if (gaId) {
 assert.match(gaId,/^G-[A-Z0-9]+$/);
 const hp=path.join(outDir,'book-hp');
 fs.copyFileSync('src/lib/hpAnalytics.js',path.join(hp,'analytics.js'));
 const index=path.join(hp,'index.html');
 fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace('</head>',
   '<script type="module" src="measure.js" data-tag="'+gaId+'"></script></head>'));
 const csp=all.headers.find(h=>h.key==='Content-Security-Policy').value;
 config.headers.push({source:'/book-hp/index.html',headers:[{key:'Content-Security-Policy',
   value:csp.replace("script-src 'self'", "script-src 'self' https://www.googletagmanager.com")
     .replace("connect-src 'self'", "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com")
     .replace("img-src 'self'", "img-src 'self' https://*.google-analytics.com https://www.googletagmanager.com")}]});
}
const privateKeys='app entry family family_connect gift_three beta dev token supporter_invite sharing_invite family_invite family_invite_checkout sequence family_tree_views family_ring_review family_person_review interview_addon_project session_id hp_checkout hp_checkout_test individual_application guest_trial guest_trial_claim checkout consultation gift purchase_for purchase_review purchase_handoff supporter_sms memory_request request_token admin info code access_token public_id voice book_family book_ui_review family_records_preview family_home_preview family_group_preview web_book book project invite'.split(' ');
for(const key of privateKeys)config.headers.push({source:'/',has:[{type:'query',key}],headers:robots});
fs.writeFileSync(path.join(outDir,'vercel.json'),JSON.stringify(config,null,2));
const files=filesUnder(outDir);
assert.ok(files.every(p=>!/(?:private|\.env|\.map$)/i.test(path.relative(outDir,p))));
assert.ok(!files.some(p=>path.relative(outDir,p)==='answer-ui-review.html'),'Review-only page in production artifact');
const code=files.filter(p=>/\.(js|html|json)$/.test(p)).map(p=>fs.readFileSync(p,'utf8')).join('\n');
// The client retains a TEST-only URL comparison to block test invitations.
// The release configuration and embedded client key must still point to production.
assert.equal(process.env.VITE_SUPABASE_URL,`https://${ref}.supabase.co`);
assert.ok(!fs.readFileSync(path.join(outDir,'vercel.json'),'utf8').includes('zpswxefgfabzvxdbtyvq'),'TEST endpoint configured');
assert.ok(code.includes(ref),'Production endpoint missing');
assert.ok(!/(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|sb_secret_[A-Za-z0-9]/.test(code));
for(const jwt of code.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)||[]){
 const claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString());assert.equal(claims.role,'anon');assert.equal(claims.ref,ref);
}
assert.ok(files.some(p=>/AdminReview.*\.js$/.test(p)),'Admin missing');
assert.ok(files.some(p=>/FamilyPlaceApp.*\.js$/.test(p)),'Family app missing');
fs.mkdirSync(path.join(outDir,'.vercel'),{recursive:true});
fs.writeFileSync(path.join(outDir,'.vercel/project.json'),JSON.stringify({projectId:'prj_WZM2OzVMdtm4x6VbwWLeISqMzjM4',orgId:'team_027fdPcnI7A33ybpJtw7Db4D',projectName:'tateyoko-book'}));
const report={ref,at:new Date().toISOString(),adminBundle:true,sourceMaps:false,testEndpointConfigured:false,bookProductionEnabled:enableBookProduction,webBookPreview,deployed:false,
 files:files.map(p=>({file:path.relative(outDir,p),sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}))};
fs.mkdirSync('output/production-cutover-20260916',{recursive:true});
fs.writeFileSync('output/production-cutover-20260916/build-manifest.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({ref,files:files.length,adminBundle:true,testEndpointConfigured:false}));
