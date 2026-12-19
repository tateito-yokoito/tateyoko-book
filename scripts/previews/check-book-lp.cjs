const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict')
const url='file://'+process.cwd()+'/output/lp-dec/BOOK.html'
;(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({reducedMotion:'reduce'})
await p.goto(url);p.setDefaultTimeout(6000)
console.log("images",await p.locator("img").count())
await p.locator("video").evaluate(v=>{v.scrollIntoView();v.muted=true;return v.play()})
await p.waitForFunction(()=>document.querySelector("product-comparison-media").shadowRoot.querySelector("video").currentTime>0)
await p.locator(".voice-start").click()
await p.waitForFunction(()=>document.querySelector("audio").currentTime>0)
await p.locator(".voice-start").click()
console.log("media ok")
await p.evaluate(()=>Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()})))
const l=s=>p.locator(s)
for(const width of [390,1363,320,375,430,768,941,1024]){
await p.setViewportSize({width,height:920})
const check=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
await check()
const snap=async(s,n)=>{if([390,1363].includes(width))await l(s).screenshot({path:'docs/book-lp/'+width+'-'+n+'.jpg',quality:83})}
await snap('.hjr-hero','hero');await snap('.hope','hope')
const invitation = '子どもの頃の話、今度聞かせてほしいな。声でも文字でも答えられる無料の質問が3つあるよ。今度一緒にやってみない？';
const trial = 'https://www.tateito-yokoito.jp/?guest_trial=1';
const payload = invitation + '\n' + trial;
assert.equal(await l('#voices').count(),0);
assert.equal(await l('#book + #free').count(),1);
assert.equal(await l('.hjr-share').count(),2);
for (const section of ['.hope','#parent-gift']) {
  const share = l(section+' .hjr-share');
  const toggle = share.locator('summary');
  const copy = share.locator('button');
  const text = share.locator('.hjr-invitation');
  await toggle.click();
  await check();
  assert.equal(await text.textContent(), invitation);
  assert(!(await share.innerText()).includes(trial));
  assert.equal(await share.locator('a').getAttribute('href'), 'https://line.me/R/msg/text/?'+encodeURIComponent(payload));
  if (section==='.hope') await snap('.hope','line');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined}));
  await copy.click();
  await p.waitForFunction(q=>document.querySelector(q).innerText.includes('選択してコピー'),section+' .hjr-share');
  assert.equal(await text.textContent(),payload);
  await check();
  if (section==='.hope') await snap('.hope','manual');
  await p.evaluate(()=>{
    window.copied=null;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.copied=t}}});
  });
  await copy.click();
  await share.getByText('文面とURLをコピーしました。',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>window.copied),payload);
  assert(!(await share.innerText()).includes(trial));
  if (section==='.hope') await snap('.hope','copied');
  await toggle.click();
}
await l('.hope a[href="#parent-gift"]').click()
assert.equal(new URL(p.url()).hash,'#parent-gift')
await snap('.ways','parent')
await l('#parent-gift a[href="#guarantee"]').click()
assert(await l('#guarantee').evaluate(e=>e.open))
await snap('.book-facts','specs')
await snap('#book','price')
await l('#guarantee summary').click()
console.log(width,'ok')
}
}finally{await b.close()}})()
