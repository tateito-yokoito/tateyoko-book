import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const site = 'https://www.tateito-yokoito.jp/';
const brand = 'たて糸∞よこ糸';
const title = brand + '｜声も残せる自分史・人生史の本と家系図アプリ';
const description = '親や自分の人生を、声と写真とともに一冊の本に。スマホで手軽に作れる自分史・人生史と、家族で育てる無料の家系図アプリ。35,000円から、月額料金不要。無料の3問体験もご用意しています。';
const aliases = ['たて糸よこ糸','たて糸 よこ糸','たていとよこいと','縦糸横糸','たてよこ'];
const org = {'@id':'https://saltlight.co.jp/#organization'};
const website = {'@id':site+'#website'};
const companyLink = html => html.replace('>運営会社</a>', '>運営会社｜株式会社SaltLight（ソルトライト）</a>');
const pages = [
  {
    path:'book-hp/family.html', name:'家系図アプリ',
    title:'家族で育てる無料の家系図アプリ｜'+brand,
    description:'家系図に家族を招き、写真や声で思い出を残せます。一人ひとりの歩みを年表で振り返り、ご先祖をたどれます。BOOK購入前も家族で合計1GBまで無料。デモで体験できます。',
  },
  {
    path:'book-hp/news.html', name:'お知らせ',
    title:'お知らせ・プレスリリース｜'+brand,
    description:brand+'の公式お知らせ一覧。声も聴ける人生史の本と家系図アプリのサービス開始情報や、株式会社SaltLightのプレスリリースをご覧いただけます。',
  },
];

function publishDetail(file, page) {
  const url = site + page.path;
  const image = site+'og-share-20261009.jpg';
  let html = companyLink(fs.readFileSync(file(page.path),'utf8'))
    .replaceAll('href="./index.html','href="/')
    .replace('広告なしで1GBまで', '広告なしで1GBまで無料')
    .replace(/<meta name="robots"[^>]*>/g,'');
  const family = page.path === 'book-hp/family.html';
  const releases = [...html.matchAll(/<a class="news-row"[^>]+href="(https:[^"]+)"[^>]*>.*?<time datetime="([^"]+)".*?<span class="news-title">([^<]+)<\/span>/gs)];
  if (!family) assert.ok(releases.length, 'Missing press release');
  const entity = family ? {
    '@type':'WebApplication',name:brand+' 家系図アプリ',url,publisher:org,
    operatingSystem:'Web',applicationCategory:'LifestyleApplication',
    offers:{'@type':'Offer',price:0,priceCurrency:'JPY',description:'家族で合計1GBまで無料'}
  } : {
    '@type':'ItemList',itemListElement:releases.map(([,link,datePublished,headline],i)=>({
      '@type':'ListItem',position:i+1,item:{'@type':'Article',headline,datePublished,url:link,author:org}
    }))
  };
  const pageData = {
    '@context':'https://schema.org','@type':family?'WebPage':'CollectionPage',
    name:page.title,url,description:page.description,inLanguage:'ja',
    publisher:{...org,'@type':'Organization',name:'株式会社SaltLight'},
    isPartOf:{...website,'@type':'WebSite',name:brand,url:site},mainEntity:entity,
    breadcrumb:{'@type':'BreadcrumbList',itemListElement:[
      {'@type':'ListItem',position:1,name:brand,item:site},
      {'@type':'ListItem',position:2,name:page.name,item:url}
    ]}
  };
  html = html.replace(/<title>.*?<\/title>/, `<title>${page.title}</title>
<meta name="robots" content="index, follow">
<link rel="canonical" href="${url}">
<meta name="description" content="${page.description}">
<meta property="og:title" content="${page.title}">
<meta property="og:description" content="${page.description}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${brand}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(pageData).replaceAll('<','\\u003c')}</script>`);
  assert.ok(html.includes('href="'+url+'"') && !html.includes('noindex'));
  fs.writeFileSync(file(page.path),html);
}

function schema() {
  return {'@context':'https://schema.org','@graph':[
    {...org,'@type':'Organization',name:'株式会社SaltLight',alternateName:['株式会社ソルトライト','ソルトライト','SaltLight'],logo:'https://saltlight.co.jp/og-saltlight.png',url:'https://saltlight.co.jp/'},
    {'@type':'WebSite',...website,url:site,name:brand,alternateName:aliases,publisher:org,inLanguage:'ja'},
    ...[['スタンダード','写真入りソフトカバー',35000],['プレミアム','布張り・箔押し上製本',65000]]
      .map(([name,binding,price])=>({'@type':'Product',name:brand+' 人生史 '+name,
        description:'B5判1冊、'+binding+'。家系図アプリ（Web BOOK）付き。',
        image:site+'book-hp/assets/poster-5086b0e3da.jpg',brand:{'@type':'Brand','@id':site+'#brand',name:brand},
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
    // Deny every non-root route except these exact public documents.
    const allowed = pages.map(page=>page.path.replaceAll('.', '[.]')).join('|');
    config.headers.push({source:'/((?!(?:' + allowed + ')$).+)',headers:robots});
    for (const page of pages) publishDetail(file,page);

    if(gaId){
      const policy=config.headers.find(h=>h.source==='/book-hp/index.html');
      config.headers.push({source:'/',headers:policy.headers});
    }
    const appHeaders=[...robots,all.headers.find(h=>h.key==='Content-Security-Policy')];
    for(const key of keys)config.headers.push({source:'/',has:[{type:'query',key}],headers:appHeaders});
  }
  const legacy=fs.readFileSync(file('book-hp/index.html'),'utf8');
  // Absolute media paths keep same-document anchors and query routes intact.
  let html=companyLink(legacy)
    .replace('たて糸∞よこ糸</span>は、人生を', 'たて糸∞よこ糸</span>（たて糸よこ糸）は、人生を')
    .replace(/(src|href|poster)="(?![a-z]+:|\/|#)([^"]+)"/g,'$1="/book-hp/$2"')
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
  if(production)fs.writeFileSync(file('sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[site,...pages.map(page=>site+page.path)].map(url=>'<url><loc>'+url+'</loc></url>').join('')+'</urlset>\n');
  fs.copyFileSync('public/hp-entry.js',file('hp-entry.js'));
  fs.writeFileSync(file('vercel.json'),JSON.stringify(config,null,2));
}
