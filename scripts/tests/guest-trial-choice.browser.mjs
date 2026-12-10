import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROME_PATH });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const answers = [];
  const actions = [];
  let completed = false;
  let discarded = false;
  let discardAttempts = 0;
  const expiresAt = new Date(Date.now() + 86400000).toISOString();
  await page.route('**/functions/v1/guest-trial?action=*', async route => {
    const action = new URL(route.request().url()).searchParams.get('action');
    actions.push(action);
    let body;
    if (action === 'start') body = { sessionToken: 'a'.repeat(64), sessionId: 'guest-test', expiresAt };
    else if (action === 'status') body = discarded ? { error: 'expired' } : { status: completed ? 'completed' : 'active', expiresAt, answers };
    else if (action === 'write') {
      const post = route.request().postData() || '';
      const field = name => post.match(new RegExp(`name="${name}"\\r?\\n\\r?\\n([^\\r\\n]*)`))?.[1] || '';
      const row = { question_id: field('questionId'), transcript: field('text'),
        transcription_state: 'complete', audio_path: null };
      answers.push(row);
      body = { saved: true, transcript: row.transcript };
    } else if (action === 'complete') { completed = true; body = { complete: true }; }
    else if (action === 'discard') {
      discardAttempts += 1;
      if (discardAttempts === 1) body = { error: '一時的に削除できませんでした' };
      else { discarded = true; answers.length = 0; body = { status: 'discarded' }; }
    }
    else body = { error: 'Unexpected action' };
    await route.fulfill({ status: body.error ? 400 : 200, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  });
  await page.goto(`${process.env.GUEST_TRIAL_TEST_ORIGIN || 'http://127.0.0.1:5178'}/?guest_trial=1`);
  await page.getByRole('button', { name: '3問を始める' }).click();
  await page.getByRole('button', { name: '話して答える' }).waitFor();
  await page.getByRole('button', { name: '書いて答える' }).click();
  await page.getByRole('textbox', { name: '書いて答える' }).fill('幼い頃は公園で遊びました。');
  await page.getByRole('button', { name: '保存する' }).click();
  await page.getByText('幼い頃は公園で遊びました。').waitFor();
  assert.equal(answers.length, 1);
  assert.equal(actions.includes('save'), false);
  await page.getByRole('button', { name: '次の問いへ' }).click();
  await page.getByRole('button', { name: '話して答える' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: '書いて答える' }).waitFor();
  assert.equal(answers[0].transcript, '幼い頃は公園で遊びました。');
  for (let index = 1; index < 3; index++) {
    await page.getByRole('button', { name: '書いて答える' }).click();
    await page.getByRole('textbox', { name: '書いて答える' }).fill(`無料3問の回答 ${index + 1}`);
    await page.getByRole('button', { name: '保存する' }).click();
    await page.getByText(`無料3問の回答 ${index + 1}`).waitFor();
    await page.getByRole('button', { name: index === 2 ? '三つの問いを終える' : '次の問いへ' }).click();
  }
  await page.getByRole('heading', { name: '3問の体験が完了しました' }).waitFor();
  await page.reload();
  assert.equal(await page.locator('main').getByText('無料3問の回答 2').count(), 1);
  await page.getByRole('button', { name: 'たて糸♾️よこ糸について詳しく見る' }).click();
  await page.getByRole('heading', { name: 'たて糸♾️よこ糸ブックについて' }).waitFor();
  const continueLink = page.getByRole('link', { name: '商品を選んで購入へ進む' });
  assert.match(await continueLink.getAttribute('href'), /entry=purchase.*guest_trial_claim=1/);
  await page.getByRole('button', { name: 'ここで終了する' }).click();
  await page.getByRole('button', { name: '10日間保存する' }).click();
  const resume = await page.getByRole('textbox', { name: '再開URL' }).inputValue();
  assert.match(resume, /\?guest_trial=1#resume=a{64}$/);
  await page.goto(resume);
  await page.getByRole('heading', { name: '3問の体験が完了しました' }).waitFor();
  assert.equal(new URL(page.url()).hash, '');
  await page.getByRole('button', { name: 'ここで終了する' }).click();
  await page.getByRole('button', { name: '保存せずに終了する' }).click();
  await page.getByRole('alertdialog').getByText('先ほどの語りが消えますが').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'ここで終了する' }).count(), 1);
  await page.getByRole('button', { name: '戻る' }).click();
  assert.equal(discardAttempts, 0);
  await page.getByRole('button', { name: '保存せずに終了する' }).click();
  await page.getByRole('button', { name: 'OK' }).click();
  await page.getByRole('alert').getByText('一時的に削除できませんでした').waitFor();
  assert.equal(answers.length, 3);
  await page.getByRole('button', { name: 'OK' }).click();
  await page.waitForURL(new RegExp(`${new URL(page.url()).origin}/?$`));
  assert.equal(answers.length, 0);
  assert.equal(discarded, true);
  assert.equal(discardAttempts, 2);
  console.log('PASS guest trial shows answers, service and shared exit, resumes from URL and discards');
} finally {
  await browser.close();
}
