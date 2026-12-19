// Review-only, standalone HTML. No production entry or credentials.
const fs = require('node:fs');
const { buildSync } = require('esbuild');
const target = 'output/lp-dec';
fs.mkdirSync(target, { recursive: true });
const { outputFiles } = buildSync({
  stdin: {
    contents: "import React from 'react';import {createRoot} from 'react-dom/client';React.offlineTag=(...args)=>renderTag(React,...args);import LP from './src/landing/HomeJourneyReview.jsx'; createRoot(document.getElementById('root')).render(<LP/>)",
    resolveDir: process.cwd(),
    loader: 'jsx',
  },
  jsxFactory: 'React.offlineTag',
  bundle: true,
  minify: true,
  write: false,
  outfile: target + '/app.js',
});
const output = ext => outputFiles.find(file => file.path.endsWith(ext)).text;
const html = '<!doctype html><html lang="ja"><meta charset="UTF-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>たて糸∞よこ糸｜家族の人生を、家族のチカラに。</title><style>body{margin:0}button{font:inherit;cursor:pointer}</style>';
const data = {};
const assets = ['output/lp-dec/photos/roots.jpg',
  ...['yard','gather','interview','pages'].map(x=>'output/lp-dec/photos/'+x+'.jpg'),'site/lifestyle.jpg','site/hp-renewal/tateito-yokoito-wordmark.png','site/hp-renewal/review/book-softcover.jpg','site/hp-renewal/hero-woman-remembering.png',
  ...['timeline.png','ancestors.png','all.png','person.png','shelf.png','write.png','answer.png','question.png','near.png','rings.png'].map(x=>'site/hp-renewal/review/'+x),...['web-book-user.png','family-history-blank.jpg','present-mother-daughter.png','founder-and-son.jpg'].map(x=>'site/hp-story-preview/'+x),...['page-57-no-qr.jpg','page-58.jpg','week3-4-100s.mp3'].map(x=>'assets/book-sample-'+x)];
for (const file of assets) {
  const path = file.startsWith('output/') ? file : 'public/' + file;
  if (!fs.existsSync(path) && (file.startsWith('output/') || file.startsWith('site/hp-renewal/review/'))) {
    const size = file.endsWith('yard.jpg') ? '300 400' : file.endsWith('.png') ? '390 844' : '400 300';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size}"><rect width="100%" height="100%" fill="#ede6d8"/><text x="50%" y="50%" text-anchor="middle">非公開素材</text></svg>`;
    data['/' + file.replace('output/lp-dec/photos/', 'site/book-lp/')] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    console.warn('Private asset omitted', file);
    continue;
  }
  const type = file.endsWith('.mp3') ? 'audio/mpeg' : file.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  data['/' + file.replace('output/lp-dec/photos/', 'site/book-lp/')] = 'data:' + type + ';base64,' + fs.readFileSync(path).toString('base64');
}
const asset=name=>fs.readFileSync('public/assets/'+name)
const media=asset('product-comparison-media.js').toString()
  .replace('<link rel="stylesheet" href="/assets/product-comparison-media.css">','<style>'+asset('product-comparison-media.css')+'</style>')
  .replaceAll('/assets/product-plan-comparison-fallback.jpg','data:image/jpeg;base64,'+asset('product-plan-comparison-fallback.jpg').toString('base64'))
  .replace('/assets/product-plan-comparison.mp4','data:video/mp4;base64,'+asset('product-plan-comparison.mp4').toString('base64'))
const js=output('.js').replace(/<\/script/gi,'<\\/script');
fs.writeFileSync('output/lp-dec/BOOK.html',html+'<style>'+output('.css')+'</style><div id="root"></div><script type="module">'+media+'</script><script>const files='+JSON.stringify(data)+';function renderTag(react,type,props,...children){if(props&&files[props.src])props.src=files[props.src];return react.createElement(type,props,...children)};'+js+'</script></html>')
