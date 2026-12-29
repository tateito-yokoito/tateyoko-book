const {chromium}=require(process.env.QA_PLAYWRIGHT_PATH||'playwright-core');
const assert=require('node:assert/strict');
const base=process.argv[2];
assert.match(base,/^https:\/\/tateyoko-book-test-[a-z0-9-]+\.vercel\.app$/);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.QA_CHROME_PATH});
 const results=[];
 async function check(role,edition,width,review=false){
   const c=await browser.newContext({viewport:{width,height:width===390?844:900},hasTouch:width===390,isMobile:width===390,serviceWorkers:'block'});
   const p=await c.newPage();p.setDefaultTimeout(15000);p.setDefaultNavigationTimeout(45000);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   const id=[role,edition,width,review?'review':'home'].join('-');
   try{
     await p.goto(base+'/app?book_home_sample='+role+'&edition='+edition+(review?'&review=1':''),{waitUntil:'domcontentloaded'});
     const q=s=>p.locator(s);
     await q('.ah-theme h1').waitFor();
     assert.match(await q('.ah-theme h1').innerText(),/幼い頃/);
     assert.equal(await q('.family-supporter-context-return').count(),1);
     assert.equal(await q('.family-supporter-context-badge').innerText(),{subject:'本人',facilitator:'制作管理中',co_manager:'共同管理中',helper:'お手伝い中',studio:'制作代行'}[role]);
     assert.equal(await q('.ah-content a').count(),0);
     assert.equal(await q('.ah-primary').isEnabled(),role!=='helper');
     assert.deepEqual(await q('.ah-row').evaluateAll(rows=>rows.map(b=>b.querySelector('.ah-label').firstChild.textContent)),['質問と収録内容','他の人にも質問を送る','BOOKを仕上げる']);
     assert.equal(await q('.ah-row').nth(1).isEnabled(),!['helper','studio'].includes(role));
     assert.equal(await q('.ah-row').nth(2).isEnabled(),role!=='helper');
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     if(process.env.QA_SCREENSHOTS)await p.screenshot({path:process.env.QA_SCREENSHOTS+'/'+id+'.png',fullPage:true});
     await q('.ah-row').first().click();
     const nav=q('.book-contents nav button');
     await nav.first().waitFor();
     assert.equal(await nav.nth(review?1:0).getAttribute('aria-pressed'),'true');
     await nav.first().click();await q('.bc-theme').first().click();await q('.bc-row').first().waitFor();
     await nav.nth(1).click();await q('.bc-theme').first().click();await q('.bc-story').first().click();
     assert.match(await q('.bc-body').innerText(),/小さな川/);
     await q('.book-contents header button').click();await q('.book-contents header button').click();
     await q('.ah-footer button').click();
     await q('.book-production-settings').waitFor();
     const text=await q('.book-production-settings').innerText();
     assert.equal(text.includes('本人を招待'),role==='facilitator');
     assert.equal(text.includes('共同制作に招待'),role==='facilitator');
     assert.equal(text.includes('語りごとの非公開設定'),role==='subject');
     await q('.book-delivery-back').click();await q('.ah-theme h1').waitFor();
     assert.deepEqual(errors,[]);
     results.push(id);console.log('PASS',id);
   }catch(e){console.error('FAIL',id,e.message.slice(0,210),errors.slice(0,2),(await p.locator('body').innerText()).slice(0,220));process.exitCode=1}
   finally{await c.close()}
 }
 try{
   for(const role of (process.env.QA_ROLES||'subject,facilitator,co_manager,helper,studio').split(',')){
     await Promise.all(['old','new'].flatMap(v=>[390,1366].map(w=>check(role,v,w))));
     if(process.exitCode)break;
   }
   if(!process.exitCode&&!process.env.QA_ROLES)await Promise.all(['subject','studio'].map(role=>check(role,'new',390,true)));
   console.log('total',results.length);
 }finally{await browser.close()}
})();
