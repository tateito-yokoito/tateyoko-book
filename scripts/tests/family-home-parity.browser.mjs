import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const [testUrl] = process.argv.slice(2);
const origin = new URL(testUrl).origin;
assert.match(origin, /^https:\/\/tateyoko-book-test(?:-[a-z0-9-]+)?\.vercel\.app$/);

const storageState = process.env.QA_FAMILY_HOME_STORAGE_STATE;
assert.ok(storageState, 'Provide a signed-in TEST browser state');
const appPath = process.env.QA_FAMILY_HOME_APP_PATH || '/app';
const appUrl = new URL(appPath, origin);
assert.equal(appUrl.origin, origin);
assert.equal(appUrl.pathname, '/app');
const screenshots = process.env.QA_FAMILY_HOME_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive:true });

const browser = await chromium.launch({ headless:true, executablePath:process.env.QA_CHROME_PATH });
try {
  for (const [size, viewport] of Object.entries({
    mobile:{ width:390, height:844 },
    tablet:{ width:768, height:1024 },
    compact:{ width:1024, height:900 },
    desktop:{ width:1440, height:1000 },
    wide:{ width:1920, height:1080 },
  })) {
    const layouts = [];
    for (const mode of ['app','demo']) {
      const context = await browser.newContext({
        viewport, isMobile:size==='mobile', hasTouch:size==='mobile', serviceWorkers:'block',
        ...(mode==='app' ? {storageState} : {}),
      });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(20000);
        await page.goto(mode==='app' ? appUrl.href : origin+'/demo', { waitUntil:'domcontentloaded' });
        const tree = page.getByRole('button', { name:'家系図を開く', exact:true });
        const people = page.locator('#fp-home-people');
        await people.getByRole('heading', { name:'家族の人たち' }).waitFor();
        await tree.waitFor();
        const brand = page.getByRole('button', { name:'たて糸♾️よこ糸 公式サイト', exact:true });
        const account = page.locator('.fp-home-account');
        await brand.waitFor();
        if (mode === 'app') {
          await account.waitFor();
          assert.ok((await account.getAttribute('title'))?.trim());
        } else {
          assert.equal(await account.count(), 0);
        }
        if (size === 'mobile' || size === 'desktop') {
          const homeBefore = page.url();
          const confirmBrand = accept => Promise.all([
            page.waitForEvent('dialog').then(async dialog => {
              assert.equal(dialog.type(), 'confirm');
              assert.match(dialog.message(), /公式サイトへ移動しますか/);
              if (accept) await dialog.accept();
              else await dialog.dismiss();
            }),
            brand.click(),
          ]);
          await confirmBrand(false);
          assert.equal(page.url(), homeBefore);
          await Promise.all([
            page.waitForURL('https://www.tateito-yokoito.jp/', { waitUntil:'domcontentloaded' }),
            confirmBrand(true),
          ]);
          await page.goBack({ waitUntil:'domcontentloaded' });
          await people.getByRole('heading', { name:'家族の人たち' }).waitFor();
          await tree.waitFor();
        }
        layouts.push(await page.evaluate(() => {
          const home = document.querySelector('.fp-home-growth-layout');
          const tree = home?.querySelector('.fhg-growth');
          const people = home?.querySelector('#fp-home-people');
          const heading = people?.querySelector('h2');
          if (!tree || !people || !heading) throw new Error('The shared family home is missing');
          const treeBox = tree.getBoundingClientRect();
          const peopleBox = people.getBoundingClientRect();
          const titleBox = heading.getBoundingClientRect();
          return {
            treeWidth:Math.round(treeBox.width), peopleWidth:Math.round(peopleBox.width),
            treeBorder:getComputedStyle(tree).borderTopWidth,
            peopleBorder:getComputedStyle(people).borderTopWidth,
            titleInside:titleBox.top > peopleBox.top && titleBox.bottom < peopleBox.bottom,
            treeFirst:treeBox.bottom < peopleBox.top,
            noHorizontalOverflow:document.documentElement.scrollWidth <= window.innerWidth + 1,
          };
        }));
        assert.match(await tree.innerText(), /みんなで育てる家族の宝/);
        const wide = viewport.width >= 960;
        const responsive = await page.evaluate(() => {
          const box = selector => document.querySelector(selector).getBoundingClientRect();
          const tree = box('.fhg-growth');
          const records = box('.fhg-news');
          const people = box('#fp-home-people');
          const banner = box('.fp-home-hero');
          const nav = box('.fp-home-nav');
          const header = box('.fp-home-header');
          return {
            sideBySide: records.left > tree.right,
            peopleFullWidth: Math.abs(people.width - banner.width) < 2,
            navAtTop: Math.abs(nav.top - header.bottom) < 2 && nav.bottom <= banner.top + 1,
            navAtBottom: Math.abs(nav.bottom - innerHeight) < 2,
            accountCentered: !document.querySelector('.fp-home-account') ||
              Math.abs((box('.fp-home-account').left + box('.fp-home-account').right) / 2 - innerWidth / 2) < 2,
            brandClearsAccount: !document.querySelector('.fp-home-account') ||
              box('.fp-home-brand').right <= box('.fp-home-account').left,
            bannerAligned: Math.abs(banner.left - tree.left) < 2,
          };
        });
        assert.equal(responsive.sideBySide, wide, `${size} ${mode}: card columns`);
        assert.equal(responsive.navAtTop, wide, `${size} ${mode}: navigation position`);
        if (wide) {
          assert.ok(responsive.peopleFullWidth && responsive.accountCentered && responsive.bannerAligned, `${size} ${mode}`);
        } else {
          assert.ok(responsive.navAtBottom && responsive.brandClearsAccount, `${size} ${mode}: bottom navigation and compact account`);
        }
        const group = people.locator('.fp-home-group button[aria-expanded]').first();
        if (mode==='app') await page.getByRole('button',{name:/直近30日間の.*更新/}).waitFor();
        assert.equal(await group.getAttribute('aria-expanded'), 'false', `${size} ${mode}: the first family group starts closed`);
        assert.equal(await people.locator('.fp-home-group button[aria-expanded="true"]').count(), 0);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await group.scrollIntoViewIfNeeded();
        await group.click();
        await group.locator('xpath=self::*[@aria-expanded="true"]').waitFor();
        const peopleColumns = await people.locator('.fp-home-group').first().locator('.fp-home-people-list').evaluate(list =>
          getComputedStyle(list).gridTemplateColumns.split(' ').length);
        assert.equal(peopleColumns, viewport.width >= 1440 ? 3 : wide ? 2 : 1, `${size} ${mode}: open group columns`);
        if (size === 'mobile' || size === 'desktop') {
          const personErrors = [];
          const capturePersonError = error => personErrors.push(error.message);
          page.on('pageerror', capturePersonError);
          await people.locator('.fp-home-group').first().locator('.fp-home-person').first().click();
          const personPage = page.locator('.fp-person-page');
          await personPage.getByText('人物ページ', { exact:true }).waitFor();
          for (const tab of ['記録', '年表', '年輪', '本棚']) {
            await personPage.getByRole('tab', { name:tab, exact:true }).click();
            await personPage.getByRole('tab', { name:tab, exact:true, selected:true }).waitFor();
          }
          assert.deepEqual(personErrors, [], `${size} ${mode}: person page runtime errors`);
          page.off('pageerror', capturePersonError);
          await personPage.getByRole('button', { name:'ホームへ戻る', exact:true }).click();
          if (await group.getAttribute('aria-expanded') === 'false') await group.click();
        }
        await group.click();
        await group.locator('xpath=self::*[@aria-expanded="false"]').waitFor();

        const metrics = page.locator('.fhg-growth-toggle');
        assert.deepEqual(await metrics.locator('.fhg-growth-summary > span > span').allTextContents(),
          ['家系図','参加','記録','語り']);
        if (mode==='demo') assert.match(await metrics.innerText(),/参加\s*—/);
        await metrics.click();
        await page.getByText('参加状況',{exact:true}).waitFor();
        await metrics.click();
        const news = page.getByRole('button',{name:/直近30日間の.*更新/});
        await news.click();
        await news.locator('xpath=self::*[@aria-expanded="true"]').waitFor();
        await news.click();
        await news.locator('xpath=self::*[@aria-expanded="false"]').waitFor();
        if (screenshots) {
          await page.evaluate(async () => {
            await document.fonts.ready;
            const hero = document.querySelector('.fp-home-hero');
            const background = new Image();
            background.src = getComputedStyle(hero).backgroundImage.match(/url\(["']?([^"'\)]+)["']?\)/)[1];
            await Promise.all([background, ...document.querySelectorAll('.fhg-growth img')].map(img => img.decode()));
          });
          // Record only the first viewport, without publishing or editing any content.
          await page.evaluate(() => window.scrollTo(0,0));
          await page.screenshot({ path:join(screenshots,`family-home-${mode}-${size}.png`) });
        }
        await tree.click();
        await page.locator('.ft-page').waitFor({state:'attached'});
      } finally {
        await context.close();
      }
    }
    const [app,demo] = layouts;
    assert.deepEqual(app,demo,`${size}: the app and demo must use the same layout`);
    assert.ok(app.titleInside && app.treeFirst && app.noHorizontalOverflow, size);
    assert.notEqual(app.treeBorder,'0px');
    assert.notEqual(app.peopleBorder,'0px');
    console.log(`PASS ${size} (${viewport.width}px): shared cards, navigation, people columns and open/close`);
  }
} finally {
  await browser.close();
}
