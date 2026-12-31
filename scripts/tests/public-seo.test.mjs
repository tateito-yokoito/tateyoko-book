import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {stagePublicHome} from '../deploy/public-home.mjs';

const site = 'https://www.tateito-yokoito.jp/';
const pages = ['', 'book-hp/family.html', 'book-hp/news.html'];
for (const production of [true,false]) test('SEO visibility: '+(production?'production':'preview'), t=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'public-seo-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const read=name=>fs.readFileSync(path.join(out,name),'utf8');
  fs.copyFileSync('index.html',path.join(out,'index.html'));
  fs.mkdirSync(path.join(out,'book-hp'));
  for(const name of fs.readdirSync('public/book-hp').filter(n=>n.endsWith('.html')))
    fs.copyFileSync('public/book-hp/'+name,path.join(out,'book-hp',name));
  const config=JSON.parse(fs.readFileSync('scripts/deploy/public-test.vercel.json'));
  config.rewrites=JSON.parse(fs.readFileSync('vercel.json')).rewrites;
  stagePublicHome(out,config,{production});
  const rules=config.headers.filter(r=>r.headers.some(h=>h.key==='X-Robots-Tag'&&h.value.includes('noindex')));
  const excluded=(url,key)=>rules.some(r=>new RegExp('^'+r.source+'$').test(url)
    && (!r.has || r.has.some(h=>h.type==='query' && h.key===key)));
  for(const name of pages) {
    assert.equal(excluded('/'+name),!production,name);
    if(!production) continue;
    const html=read(name||'home.html');
    assert.ok(html.includes('rel="canonical" href="'+site+name+'"'));
    assert.ok(html.includes('name="robots" content="index, follow"'));
    assert.doesNotMatch(html,/noindex/);
    assert.equal(html.match(/<h1[ >]/g)?.length,1);
    assert.ok(html.includes('運営会社｜株式会社SaltLight'));
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    if(name) {
      assert.equal(data.breadcrumb.itemListElement[1].item,site+name);
      assert.equal(data.mainEntity['@type'],name.includes('family')?'WebApplication':'ItemList');
    } else {
      assert.ok(data['@graph'].find(x=>x['@type']==='WebSite').alternateName.includes('たて糸よこ糸'));
      assert.match(html,/自分史・人生史/);
    }
  }
  for (const key of ['app','guest_trial','token','family_invite','admin','web_book','voice','session_id']) {
    assert.ok(excluded('/',key),key);
    assert.ok(config.rewrites.some(r=>r.source==='/' && r.has?.[0].key===key && r.destination==='/app-shell.html'),key);
  }
  for (const url of ['/app-shell.html','/home.html','/login','/demo','/admin','/book-hp/news.html/extra',
    '/book-hp/familyXhtml','/personal/voice','/book-hp/preview.html','/book-hp/index.html'])
    assert.ok(excluded(url),url);
  for(const r of config.rewrites.filter(r=>r.destination==='/app-shell.html'))
    assert.ok(excluded(r.source,r.has?.[0].key),JSON.stringify(r));
  assert.match(read('app-shell.html'),/name="robots" content="noindex/);
  if(production) {
    assert.deepEqual(Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]),pages.map(n=>site+n));
    assert.ok(read('robots.txt').includes('Sitemap: '+site+'sitemap.xml'));
  } else {
    assert.match(read('robots.txt'),/Disallow: \//);
    assert.ok(!fs.existsSync(path.join(out,'sitemap.xml')));
  }
});
