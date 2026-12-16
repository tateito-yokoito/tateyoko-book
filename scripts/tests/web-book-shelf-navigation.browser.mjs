import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const origin = new URL(process.argv[2]).origin;
assert.match(origin, /^https:\/\/tateyoko-book-test(?:-[a-z0-9-]+)?\.vercel\.app$/);
const app = new URL(process.env.QA_FAMILY_HOME_APP_PATH || '/app', origin);
assert.equal(app.origin, origin);
assert.equal(app.pathname, '/app');
assert.ok(process.env.QA_FAMILY_HOME_STORAGE_STATE, 'Provide a signed-in TEST browser state');

const browser = await chromium.launch({ headless:true, timeout:20000, args:['--disable-gpu'], executablePath:process.env.QA_CHROME_PATH });
const backName = '本棚へ戻る';

async function assertOfficialSite(page) {
  const logo = page.getByRole('button', { name:'たて糸♾️よこ糸サイト', exact:true });
  const url = page.url();
  await logo.click();
  const dialog = page.getByRole('dialog', { name:/新しいタブで開きますか/ });
  await dialog.waitFor();
  assert.equal(page.url(), url);
  await dialog.getByRole('button', { name:'キャンセル', exact:true }).click();
  await dialog.waitFor({ state:'hidden' });
  assert.equal(page.url(), url);
  assert.ok(await logo.evaluate(node => node === document.activeElement));
  await logo.click();
  await dialog.waitFor();
  const [popup] = await Promise.all([
    page.context().waitForEvent('page'),
    dialog.getByRole('link', { name:'開く ↗', exact:true }).click(),
  ]);
  try {
    await popup.waitForURL('https://www.tateito-yokoito.jp/', { waitUntil:'domcontentloaded' });
    assert.equal(page.url(), url);
    await dialog.waitFor({ state:'hidden' });
  } finally {
    await popup.close();
  }
}

async function checkStandalone(device, href) {
  const page = await browser.newPage({ ...device, serviceWorkers:'block' });
  page.setDefaultTimeout(20000);
  try {
    await page.goto(href, { waitUntil:'domcontentloaded' });
    await page.locator('.wb-header').getByText('Web BOOK',{exact:true}).waitFor();
    assert.equal(await page.locator('.wb-header').getByRole('link',{name:backName,exact:true}).count(),0);
    await assertOfficialSite(page);
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 1440]) {
    const device = {
      viewport:{width,height:width===390 ? 844 : 1000},
      isMobile:width===390, hasTouch:width===390,
    };
    for (const mode of ['app','demo']) {
      const context = await browser.newContext({
        ...device, serviceWorkers:'block',
        ...(mode==='app' ? {storageState:process.env.QA_FAMILY_HOME_STORAGE_STATE} : {}),
      });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(20000);
        await page.goto(mode==='app' ? app.href : origin+'/demo', { waitUntil:'domcontentloaded' });
        const groups = page.locator('#fp-home-people');
        await groups.getByRole('heading',{name:'家族の人たち',exact:true}).waitFor();
        await groups.getByRole('button',{name:'すべての人物を検索',exact:true}).click();
        await groups.getByRole('searchbox',{name:'名前を検索'}).fill('紡木 誠');
        await groups.getByRole('button',{name:'紡木 誠',exact:true}).click();
        const shelf = page.getByRole('tab',{name:'本棚',exact:true});
        await shelf.click();
        const title = '45年目の現在地';
        const book = page.locator('.fp-person-book').filter({hasText:title});
        const openBook = book.getByRole('link',{name:'Webブックを読む',exact:true});
        await openBook.click();
        const back = page.getByRole('link', {name:backName,exact:true});
        await back.waitFor();
        const readerUrl = new URL(page.url());
        assert.equal(readerUrl.searchParams.has('from_shelf'),false);
        assert.equal(readerUrl.searchParams.has('shelf_person'),false);
        assert.equal(readerUrl.searchParams.has('shelf_family'),false);
        const returnUrl = new URL(await back.getAttribute('href'),origin);
        assert.equal(returnUrl.pathname,mode==='app' ? '/app' : '/demo');
        assert.equal(returnUrl.searchParams.get('tab'),'books');
        assert.ok(returnUrl.searchParams.get('person'));
        if (mode==='app' && app.searchParams.has('family_group')) {
          assert.equal(returnUrl.searchParams.get('family_group'),app.searchParams.get('family_group'));
        }
        await page.reload({waitUntil:'domcontentloaded'});
        await back.waitFor();
        await assertOfficialSite(page);
        await back.click();
        await openBook.waitFor();
        assert.equal(await shelf.getAttribute('aria-selected'),'true');

        // A fresh tab opened from the copied reader address has no return state.
        await checkStandalone(device,readerUrl.href);
        if (mode==='demo') {
          const qr = new URL('/',origin);
          qr.searchParams.set('voice',readerUrl.searchParams.get('voice'));
          await checkStandalone(device,qr.href);
        }
        console.log(`PASS ${width}px ${mode}: original bookshelf, copied address and confirmed separate tab${mode==='demo' ? ', printed QR URL' : ''}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
