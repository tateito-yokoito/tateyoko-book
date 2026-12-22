import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const resolveTool = createRequire(import.meta.url);
const {chromium} = resolveTool(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const [target, fixtureFile, microphoneFile, imageFile] = process.argv.slice(2);
const origin = new URL(target).origin;
assert.match(origin, /^https:\/\/tateyoko-book-test(?:-[a-z\d-]+)?\.vercel\.app$/);
const fixture = JSON.parse(readFileSync(fixtureFile,'utf8'));
const ref = 'zpswxefgfabzvxdbtyvq';
const apiOrigin = 'https://' + ref + '.supabase.co';
const raw = execFileSync(process.env.QA_SUPABASE_CLI,['projects','api-keys','--project-ref',ref,'--output','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const serviceKey = JSON.parse(raw.slice(raw.indexOf('['))).find(item => item.name === 'service_role').api_key;
const stored = async (table, filter) => {
  const result = await fetch(apiOrigin + '/rest/v1/' + table + '?' + filter,{
    headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey},
  });
  assert.ok(result.ok, 'TEST fixture read failed');
  return result.json();
};
const browser = await chromium.launch({
  executablePath:process.env.QA_CHROME_PATH, headless:true,
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture='+microphoneFile],
});
const button = (page,name) => page.getByRole('button',{name,exact:true});
const bodyBox = page => page.getByRole('textbox',{name:'回答の文章',exact:true});
const open = async (page,url) => {
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/質問を見る/}).click();
};
const assertGuest = async page => {
  assert.equal(await page.evaluate(ref => localStorage.getItem('sb-'+ref+'-auth-token'),ref),null);
};
const responseFor = (page,action) => page.waitForResponse(r => r.url()===apiOrigin+'/functions/v1/story-request'
  && r.request().method()==='POST' && r.request().postDataJSON()?.action===action);
const responseJson = async response => (await response).json();
const action = async (page, name, click) => {
  const result = responseFor(page,name);
  await click();
  return responseJson(result);
};
try {
  for (const [i,link] of fixture.links.entries()) {
    const count = i+1;
    assert.match(link.id,/^[a-f0-9-]{36}$/);
    const url = new URL('/?'+link.query.replace(/^\?/,''),origin).href;
    const owned = await stored('theme_memory_requests','select=book_project_id,requester_user_id&id=eq.'+link.id);
    assert.deepEqual(owned,[{book_project_id:fixture.book,requester_user_id:fixture.ownerId}]);
    const context = await browser.newContext({viewport:{width:390,height:844},permissions:['microphone'],serviceWorkers:'block'});
    try {
      const errors = [];
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on('pageerror',e=>errors.push(e.message));
      let fail;
      await page.route(apiOrigin+'/functions/v1/story-request',async route => {
        const request = route.request();
        if (fail && request.method()==='POST' && request.postDataJSON()?.action===fail) {
          fail = null;
          await route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},json:{success:false,error:'TEST 通信エラー'}});
        } else await route.continue();
      });
      await open(page,url);
      await assertGuest(page);
      if (count===3) {
        await button(page,'声で答える').click();
        await button(page,'録音を始める').click();
        await button(page,'録音を一時停止').waitFor();
        await page.getByText('録音中',{exact:true}).waitFor();
        await page.waitForTimeout(6500);
        fail='sign_upload';
        await button(page,'録音を終える').click();
        await button(page,'端末に残った録音を送る').waitFor();
        await open(page,url);
        await button(page,'端末に残った録音を送る').waitFor();
        fail='save_draft';
        const lostSave = await action(page,'save_draft',()=>button(page,'端末に残った録音を送る').click());
        assert.equal(lostSave.success,false);
        await button(page,'端末に残った録音を送る').waitFor();
        fail='transcribe';
        await button(page,'端末に残った録音を送る').click();
        await button(page,'文字起こしを再試行').waitFor();
        const transcript = await action(page,'transcribe',()=>button(page,'文字起こしを再試行').click());
        assert.equal(transcript.success,true,transcript.error);
        assert.ok(transcript.transcript?.trim(),'TEST transcription should return text');
        await page.waitForFunction(()=>Boolean(document.querySelector('textarea')?.value.trim()));
        await page.locator('audio').first().waitFor({state:'attached'});
        console.log('PASS guest recording, persisted audio reopen, failed upload retry, failed transcription retry, real transcription and audio player');
        const polish = responseFor(page,'polish');
        await button(page,'✦ 整える').click();
        await button(page,'語り調').click();
        const result = await responseJson(polish);
        assert.equal(result.success,true,result.error);
        await page.getByRole('heading',{name:'整えた文章を確認',exact:true}).waitFor();
        await button(page,'この文章を使う').click();
        await bodyBox(page).waitFor();
        console.log('PASS AI polish through the shared editor and explicit adoption');
      } else {
        await button(page,'書き込む').click();
      }

      for (let question=1; question<=count; question++) {
        const text='架空のTEST回答 '+count+'問・'+question+'。庭で家族と朝顔を育てました。';
        if (count===1) fail='save_draft';
        const wire = responseFor(page,'save_draft');
        await bodyBox(page).fill(text);
        const uploaded = await responseJson(wire);
        if (count===1) {
          assert.equal(uploaded.success,false);
          await button(page,'保存を再試行する').waitFor();
          await open(page,url);
          await button(page,'編集する').click();
          assert.equal(await bodyBox(page).inputValue(),text);
          assert.equal((await action(page,'save_draft',()=>button(page,'保存する').click())).success,true);
          console.log('PASS guest local draft after reload and retried save');
          continue;
        }
        assert.equal(uploaded.success,true,uploaded.error);
        if (count===2 && question===1) {
          const reopened = await browser.newContext({viewport:{width:390,height:844}});
          try {
            const second = await reopened.newPage();
            await open(second,url);
            await button(second,'編集する').click();
            assert.equal(await bodyBox(second).inputValue(), text);
            await assertGuest(second);
          } finally { await reopened.close(); }
          await button(page,'写真を添える').click();
          const [chooser] = await Promise.all([page.waitForEvent('filechooser'),button(page,'画像を選んで補正する').click()]);
          await chooser.setFiles(imageFile);
          await page.getByRole('img',{name:'スキャン写真のプレビュー'}).waitFor();
          await button(page,'台形補正').click();
          await button(page,'切り抜きを完了').click();
          await button(page,'この写真を使う').click();
          await page.getByRole('button',{name:'写真 1 を見る'}).waitFor();
          await button(page,'写真を添える').click();
          const [original] = await Promise.all([page.waitForEvent('filechooser'),button(page,'そのまま添える').click()]);
          await original.setFiles(imageFile);
          await page.getByRole('button',{name:'写真 2 を見る'}).waitFor();
          console.log('PASS guest server draft on another browser and corrected plus original photo attachment');
        }
        await button(page,'保存する').click();
        if (question<count) await button(page,'書き込む').click();
      }
      await page.getByRole('heading',{name:'回答を送る前に'}).waitFor();
      const submit = button(page,'回答を送る');
      assert.equal(await submit.isEnabled(),false);
      await page.getByRole('checkbox',{name:/掲載について確認/}).check();
      const submitted = await action(page,'submit',()=>submit.click());
      assert.equal(submitted.success,true,submitted.error);
      await page.getByRole('heading',{name:'ありがとうございました'}).waitFor();
      await assertGuest(page);
      const rows = await stored('theme_memory_answer_records','select=consent_at,current_text,publication_status,audio_records,photo_paths&request_id=eq.'+link.id);
      assert.equal(rows.length,count);
      assert.ok(rows.every(row=>row.consent_at && row.current_text && row.publication_status==='unreviewed'));
      if (count===2) assert.equal(rows.reduce((sum,row)=>sum+row.photo_paths.length,0),2);
      if (count===3) assert.equal(rows.reduce((sum,row)=>sum+row.audio_records.length,0),1);
      assert.deepEqual(errors,[]);
      console.log('PASS guest submitted',count,'question(s) with publication consent');
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
