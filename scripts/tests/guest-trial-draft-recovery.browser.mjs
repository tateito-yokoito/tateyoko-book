import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const origin = new URL(process.env.GUEST_TRIAL_TEST_ORIGIN || 'http://127.0.0.1:5178');
const testBackend = 'https://zpswxefgfabzvxdbtyvq.supabase.co';
const trialPath = '/?guest_trial=1';
const frontendUrl = new URL(trialPath, origin).href;
const storageKey = 'tateyoko:guest-trial:self:v1';
const endpoint = testBackend + '/functions/v1/guest-trial';
const samplePhoto = process.env.QA_GUEST_TRIAL_PHOTO;
assert(samplePhoto, 'Set QA_GUEST_TRIAL_PHOTO to a synthetic JPEG fixture');
assert(!/tateito-yokoito\.jp$/i.test(origin.hostname), 'Do not run against production');
const hash = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

const useWebKit = process.env.QA_GUEST_TRIAL_WEBKIT === '1';
const browser = useWebKit ? await webkit.launch({ headless: true }) : await chromium.launch({
  headless: true, executablePath: process.env.QA_CHROME_PATH,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

async function getTrialData(page, action, questionId) {
  return page.evaluate(async ({ endpoint, storageKey, action, questionId }) => {
    const form = new FormData();
    form.set('sessionToken', JSON.parse(localStorage.getItem(storageKey)).token);
    if (questionId) form.set('questionId', questionId);
    const response = await fetch(endpoint + '?action=' + action, { method: 'POST', body: form });
    if (!response.ok) throw new Error(action + ' HTTP ' + response.status);
    return response.json();
  }, { endpoint, storageKey, action, questionId });
}

async function draftCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tateyoko-guest-trial-drafts');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const count = database.transaction('answers').objectStore('answers').count();
      count.onerror = () => { database.close(); reject(count.error); };
      count.onsuccess = () => { database.close(); resolve(count.result); };
    };
  }));
}

async function verify(type) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true, permissions: type === 'audio' ? ['microphone'] : [] });
  await context.route('**/*', route => {
    const target = new URL(route.request().url());
    return [origin.origin, testBackend].includes(target.origin) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const button = name => page.getByRole('button', { name, exact: true });
  const startTrial = async () => {
    await page.goto(frontendUrl);
    await button('「お試し３問」を始める').click();
    await button('はじめる').click();
  };
  let initialized = false;
  try {
    await startTrial();
    initialized = true;
    const chooseQuestion = async () => page.locator('main h1, main h2').allTextContents();
    const firstQuestion = await chooseQuestion();
    const action = { photo: 'add-photo', audio: 'save', text: 'write' }[type];
    const mediaField = { photo: 'photo', audio: 'audio', text: 'text' }[type];
    const request = endpoint + '?action=' + action;
    const readMultipart = async incoming => new Request(request, {
      method: 'POST', headers: incoming.headers(), body: incoming.postDataBuffer(),
    }).formData();
    let first, resent;
    // Simulate a lost reply after the server has already stored the photo.
    // The retry must reuse the same photo ID and leave just one attachment.
    if (!useWebKit) await page.route(request, async route => {
      first = await readMultipart(route.request());
      if (type === 'photo') {
        const accepted = await route.fetch();
        assert.equal(accepted.status(), 200);
      }
      await route.abort('internetdisconnected');
    });

    const text = '架空の検証用の文章です。下書きをそのまま再送します。';
    if (type === 'text') {
      await button('書き込む').click();
      await page.getByRole('textbox').fill(text);
      if (useWebKit) await context.setOffline(true);
      await button('回答を確認する').click();
      await page.getByRole('alert').waitFor();
    } else if (type === 'photo') {
      await button('写真を添える').click();
      const chooser = page.waitForEvent('filechooser');
      await button('画像を選んで補正する').click();
      await (await chooser).setFiles({ name: 'qa-photo.jpg', mimeType: 'image/jpeg', buffer: readFileSync(samplePhoto) });
      await button('右に回転').click();
      await button('切り抜きを完了').click();
      await button('この写真を使う').waitFor();
      if (useWebKit) await context.setOffline(true);
      await button('この写真を使う').click();
      await button('写真を再試行する').waitFor();
    } else {
      await button('声で語る').click();
      await button('録音を始める').click();
      await button('録音を一時停止').waitFor();
      await new Promise(resolve => setTimeout(resolve, 2300));
      await button('録音を終える').click();
      await button('録音を再送する').waitFor();
    }
    assert.equal(await draftCount(page), 1, type + ' staged before request');
    if (useWebKit) {
      const draft = await page.evaluate(() => new Promise((resolve, reject) => {
        const open = indexedDB.open('tateyoko-guest-trial-drafts');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const read = database.transaction('answers').objectStore('answers').getAll();
          read.onerror = () => { database.close(); reject(read.error); };
          read.onsuccess = () => {
            database.close();
            const { id, questionId, bytes, fileName, mime, text } = read.result[0];
            resolve({ id, questionId, bytes: bytes && Array.from(new Uint8Array(bytes)), fileName, mime, text });
          };
        };
      }));
      first = new FormData();
      first.set('questionId', draft.questionId);
      if (type === 'photo') {
        first.set('photoId', draft.id);
        first.set('photo', new File([Uint8Array.from(draft.bytes)], draft.fileName, { type: draft.mime }));
      } else first.set('text', draft.text);
    }
    assert(first, 'the unsent draft was captured');
    if (useWebKit) await context.setOffline(false);
    else await page.unroute(request);
    if (!useWebKit) await page.route(request, async route => {
      resent = await readMultipart(route.request());
      await route.continue();
    });

    // Confirm another trial on this browser cannot see the saved first draft.
    if (type === 'text') {
      const originalSession = await page.evaluate(key => {
        const session = localStorage.getItem(key);
        localStorage.removeItem(key);
        return session;
      }, storageKey);
      await startTrial();
      await button('書き込む').click();
      assert.equal(await page.getByRole('textbox').inputValue(), '');
      await getTrialData(page, 'discard');
      await page.evaluate(([key, session]) => localStorage.setItem(key, session), [storageKey, originalSession]);
    }

    const statusRequest = endpoint + '?action=status';
    if (!useWebKit) await page.route(statusRequest, route => route.abort('internetdisconnected'));
    await page.reload();
    if (type === 'text') {
      const textbox = page.getByRole('textbox');
      await textbox.waitFor();
      assert.equal(await textbox.inputValue(), text);
    } else if (type === 'photo') {
      const preview = page.getByRole('img', { name: '未送信の切り抜き済み写真' });
      await preview.waitFor();
      await preview.evaluate(async image => { await image.decode(); if (!image.naturalWidth) throw new Error('Missing cropped photo preview'); });
    } else {
      const preview = page.locator('audio');
      await preview.waitFor();
      await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
    }
    assert.deepEqual(await chooseQuestion(), firstQuestion, 'same question after reload');
    const originalValue = first.get(mediaField);

    if (!useWebKit) await page.unroute(statusRequest);
    const requestReply = page.waitForResponse(response => response.url() === request, { timeout: 20000 });
    await button({ text: '回答を確認する', photo: '写真を再送する', audio: '録音を再送する' }[type]).click();
    assert.equal((await requestReply).status(), 200);
    if (!useWebKit) assert.equal(resent.get('questionId'), first.get('questionId'));
    if (type === 'text') {
      if (!useWebKit) assert.equal(resent.get('text'), text);
      await button('次の問いへ').waitFor();
      const { answers } = await getTrialData(page, 'status');
      assert.equal(answers.find(answer => answer.question_id === first.get('questionId')).transcript, text);
    } else if (type === 'photo') {
      if (!useWebKit) {
        assert.equal(resent.get('photoId'), first.get('photoId'));
        assert.equal(hash(await resent.get('photo').arrayBuffer()), hash(await originalValue.arrayBuffer()));
      }
      await button('この問いを終える').waitFor();
      assert.notEqual(hash(await originalValue.arrayBuffer()), hash(readFileSync(samplePhoto)), 'transformed photo');
      const { photos } = await getTrialData(page, 'photos', first.get('questionId'));
      assert.equal(photos.length, 1);
      assert.equal(photos[0].id, first.get('photoId'));
      const source = new URL(photos[0].url);
      assert.equal(source.origin, testBackend);
      const file = await page.request.get(source.href);
      assert.equal(file.status(), 200);
      assert.equal(hash(await file.body()), hash(await originalValue.arrayBuffer()));
    } else {
      assert.equal(hash(await resent.get('audio').arrayBuffer()), hash(await originalValue.arrayBuffer()));
      const { url } = await getTrialData(page, 'audio', first.get('questionId'));
      assert.equal(new URL(url).origin, testBackend);
      const file = await page.request.get(url);
      assert.equal(file.status(), 200);
      assert.equal(hash(await file.body()), hash(await originalValue.arrayBuffer()));
      // The fake microphone may have no transcribable speech. Use the normal
      // fallback after the original audio has been stored.
      const fallback = page.getByRole('textbox', { name: '話した内容' });
      await Promise.race([button('次の問いへ').waitFor(), fallback.waitFor()]);
      if (await fallback.isVisible()) {
        await fallback.fill('架空の検証用録音です。');
        await button('入力した文章で進む').click();
        await button('次の問いへ').waitFor();
      }
    }
    assert.equal(await draftCount(page), 0, type + ' cleared after acknowledged save');
    console.log('PASS', type, 'same question, restored, resent unchanged, server verified, local draft cleared');
  } finally {
    try {
      if (useWebKit) await context.setOffline(false);
      if (initialized) assert.equal((await getTrialData(page, 'discard')).status, 'discarded');
    } finally {
      await context.close();
    }
  }
}

try {
  const types = useWebKit ? ['photo', 'text'] : ['audio', 'photo', 'text'];
  const results = await Promise.allSettled(types.map(verify));
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error(result.reason);
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
