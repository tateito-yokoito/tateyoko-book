import assert from 'node:assert/strict';

const { chromium } = await import(process.env.QA_PLAYWRIGHT_PATH || 'playwright');
const origin = process.argv[2];
assert.ok(origin, 'Provide the origin of a TEST build');
const browser = await chromium.launch({ headless:true, executablePath:process.env.QA_CHROME_PATH });

try {
  for (const width of [390,1440]) {
    const page = await browser.newPage({ viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block' });
    await page.route('**/*', route => new URL(route.request().url()).origin===new URL(origin).origin
      ? route.continue() : route.abort());
    await page.goto(new URL('/?family_ring_review=1',origin).href);
    const area = page.getByRole('button',{name:/^年輪の基本共有範囲/});
    const storyScope = page.getByRole('button',{name:/^語りの共有範囲/});
    const list = page.getByRole('heading',{name:'これまでの語り'});
    const theme = page.getByRole('button',{name:/^はじまりの章/});
    const first = page.getByRole('button',{name:/ご自身のお名前を教えてください/});
    const second = page.getByRole('button',{name:/最近は、どんなふうに一日を過ごすことが多いですか/});
    const storyMenu = page.getByRole('button',{name:'語りの操作'});
    const ringBack = page.getByRole('button',{name:'年輪へ',exact:true});
    const deleteStory = async () => {
      await storyMenu.click();
      await page.getByRole('menuitem',{name:'この語りを削除'}).click();
      await page.getByRole('button',{name:'削除する',exact:true}).click();
      await list.waitFor();
      assert.equal(await area.count(),1);
      assert.equal(await storyScope.count(),0);
    };

    await area.waitFor();
    assert.equal(await area.count(),1);
    await theme.click();
    for (let i=0;i<3;i++) {
      await first.click();
      await ringBack.waitFor();
      assert.equal(await area.count(),0, 'The list control must disappear in story detail');
      await ringBack.click();
      await list.waitFor();
      assert.equal(await area.count(),1, 'Returning to the list must leave one control');
    }

    await first.click();
    await deleteStory();
    assert.equal(await first.count(),0);
    await second.click();
    await deleteStory();
    assert.equal(await theme.count(),0);

    await page.getByRole('button',{name:/^学生時代/}).click();
    await page.getByRole('button',{name:/仲の良かった友達や/}).click();
    await storyScope.waitFor();
    assert.equal(await area.count(),0);
    assert.equal(await storyScope.count(),1);
    assert.match(await storyScope.getAttribute('aria-label'),/非公開/);
    await ringBack.click();
    await area.waitFor();
    await area.click();
    await page.getByRole('region',{name:'年輪の基本共有範囲'}).waitFor();
    await page.getByRole('button',{name:'閉じる',exact:true}).click();
    assert.equal(await area.count(),1);
    console.log('PASS',width,'story navigation, consecutive deletions and sharing controls');
    await page.close();
  }
} finally {
  await browser.close();
}
