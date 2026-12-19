// Supply the matching static app build. All network requests are intercepted.
const {chromium} = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2]);
const host = 'https://www.tateito-yokoito.jp';
const {version} = require('../../supabase/functions/_shared/book-curriculum-20261214.json');

async function run(browser,width) {
  const p = await browser.newPage({viewport:{width,height:844}, isMobile:width===390, serviceWorkers:'block'});
  const calls = [];
  p.setDefaultTimeout(9000);
  await p.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:') return route.continue();
    const action = u.searchParams.get('action');
    if (['start','status','photos'].includes(action)) {
      calls.push(action);
      return route.fulfill({json:{
        sessionToken:'0'.repeat(64), expiresAt:new Date(Date.now()+3600000).toISOString(),
        questionVersion:version, answers:[], photos:[], status:'in_progress',
      },headers:{'Access-Control-Allow-Origin':host}});
    }
    const file = path.join(root,u.pathname==='/'?'index.html':u.pathname);
    if (u.origin===host && file.startsWith(root+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return route.fulfill({path:file});
    }
    return route.abort();
  });
  await p.goto('file://'+path.resolve('output/lp-dec/BOOK.html'));
  const record = async step => {
    await p.waitForTimeout(1300);
    console.log(width,step,(await p.locator('body').innerText()).slice(-105));
    await p.screenshot({path:'docs/book-lp/'+width+'-trial-'+step+'.jpg',quality:84});
  };
  await p.locator('.hjr-hero .hjr-primary').click();
  const begin = p.getByRole('button',{name:'「お試し３問」を始める'});
  await begin.waitFor();
  await record(1);
  await begin.click();
  const next = p.getByRole('button',{name:'はじめる',exact:true});
  await next.waitFor();
  await record(2);
  await next.click();
  await p.getByText('あなたの好きなことや、日々の楽しみについて教えてください。',{exact:false}).first().waitFor();
  await record(3);
  assert.deepEqual(calls.slice(0,2),['start','status']);
}
(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {for(const width of [390,1363]) await run(browser,width)}
  finally {await browser.close()}
})();
