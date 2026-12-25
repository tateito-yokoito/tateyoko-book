import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const site = 'https://www.tateito-yokoito.jp/';
const brand = 'たて糸∞よこ糸';
const title = brand + '｜声も聴ける人生史の本と家系図アプリ';
const description = 'スマホの質問に声や文字で答え、写真と一緒に人生史を一冊の本に。家系図アプリのWeb BOOKでは本人の声も聴けます。大切な人への贈り物にも。無料の3問からお試しください。';

function schema() {
  const org = {'@id':'https://saltlight.co.jp/#organization'};
  return {'@context':'https://schema.org','@graph':[
    {...org,'@type':'Organization',name:'株式会社SaltLight',url:'https://saltlight.co.jp/'},
    {'@type':'WebSite','@id':site+'#website',url:site,name:brand,publisher:org,inLanguage:'ja'},
    ...[['スタンダード','写真入りソフトカバー',35000],['プレミアム','布張り・箔押し上製本',65000]]
      .map(([name,binding,price])=>({'@type':'Product',name:brand+' 人生史 '+name,
        description:'B5判1冊、'+binding+'。家系図アプリ（Web BOOK）付き。',
        image:site+'book-hp/assets/poster-5086b0e3da.jpg',brand:{'@type':'Brand',name:brand},
        offers:{'@type':'Offer',price,priceCurrency:'JPY',url:site+'#book',seller:org}}))
  ]};
}

// Vercel checks files before rewrites. Keep / free of a physical index so
// app links are resolved server-side without changing their URL or fragment.
export function stagePublicHome(out,config,{production=false,gaId}={}) {
  const file=name=>path.join(out,name);
  const keys='app entry family family_connect gift_three beta dev token supporter_invite sharing_invite family_invite family_invite_checkout sequence family_tree_views family_ring_review family_person_review interview_addon_project session_id hp_checkout hp_checkout_test individual_application guest_trial guest_trial_claim checkout consultation gift purchase_for purchase_review purchase_handoff supporter_sms memory_request request_token admin info code access_token public_id voice book_family book_ui_review family_records_preview family_home_preview family_group_preview web_book book project invite support_project book_participation family_project library trial_person refresh_token token_hash state email_retry error error_code error_description type edition production_method'.split(' ');

  fs.renameSync(file('index.html'),file('app-shell.html'));
  for(const r of config.rewrites) if(r.destination==='/index.html') r.destination='/app-shell.html';
  for(const key of keys) config.rewrites.push({source:'/',has:[{type:'query',key}],destination:'/app-shell.html'});
  config.rewrites.push({source:'/',destination:'/home.html'},{source:'/index.html',destination:'/app-shell.html'});
  const all=config.headers.find(h=>h.source==='/(.*)');
  const robots=all.headers.filter(h=>h.key==='X-Robots-Tag');
  assert.equal(robots.length,1);
  if(production){
    all.headers=all.headers.filter(h=>h.key!=='X-Robots-Tag');
    config.headers.push({source:'/(.+)',headers:robots});

    if(gaId){
      const policy=config.headers.find(h=>h.source==='/book-hp/index.html');
      config.headers.push({source:'/',headers:policy.headers});
    }
    const appHeaders=[...robots,all.headers.find(h=>h.key==='Content-Security-Policy')];
    for(const key of keys)config.headers.push({source:'/',has:[{type:'query',key}],headers:appHeaders});
  }
  const legacy=fs.readFileSync(file('book-hp/index.html'),'utf8');
  // Absolute media paths keep same-document anchors and query routes intact.
  let html=legacy.replace(/(src|href|poster)="(?![a-z]+:|\/|#)([^"]+)"/g,'$1="/book-hp/$2"')
    .replace(/<title>.*?<\/title>/,'<title>'+title+'</title>')
    .replace(/(<meta property="og:title" content=")[^"]+/, '$1'+title)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]+/g,'$1'+description)
    .replace('</head>', '<meta property="og:site_name" content="'+brand+'"><meta property="og:locale" content="ja_JP"><meta property="og:image:alt" content="'+brand+'"><link rel="manifest" href="/pwa/manifest.webmanifest"><meta name="theme-color" content="#f8f7f2"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="'+brand+'"><script type="application/ld+json">'+JSON.stringify(schema())+'</script></head>')
    .replace('<link rel="stylesheet"', '<script src="/hp-entry.js"></script><link rel="stylesheet"')
    .replace('src="/book-hp/measure.js"','src="/book-hp/root-measure.js"');
  if(production) html=html.replace('content="noindex,nofollow"','content="index, follow"');
  assert.equal(html.includes('content="index, follow"'),production);
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1);
  assert.ok(!/<img\b(?![^>]*\balt=)/i.test(html));
  fs.writeFileSync(file('home.html'),html);
  fs.writeFileSync(file('robots.txt'),production?'User-agent: *\nAllow: /\nSitemap: '+site+'sitemap.xml\n':'User-agent: *\nDisallow: /\n');
  if(production)fs.writeFileSync(file('sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+site+'</loc></url></urlset>\n');
  fs.copyFileSync('public/hp-entry.js',file('hp-entry.js'));
  fs.writeFileSync(file('vercel.json'),JSON.stringify(config,null,2));
}
