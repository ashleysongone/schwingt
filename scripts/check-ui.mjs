// 用独立的 Chrome 会话检查排版、切换视图后的定位和谱面重绘。先启动开发服务。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const url = new URL('?score=fanfangxiang-de-zhong-custom&bars=18-19', process.argv[2] ?? 'http://localhost:5173/');
const dir = 'e2e-out/ui';
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const sizes = [
    [1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1170, 840], [1051, 800], [1024, 768],
    [940, 825], [820, 1180], [801, 991], [768, 1024], [690, 975], [430, 932], [390, 844], [360, 780],
  ];
  async function checkLayout(view) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const problems = await page.evaluate(() => {
        const result = [];
        const rect = (s) => document.querySelector(s).getBoundingClientRect();
        for (const [first, second] of [
          ['.song', '.player'], ['.player', '.studio-actions'], ['.song', '.studio-actions'],
          ['.display-group', '.rhythm-group'], ['.sing', '.hand.t0'], ['.sing', '.hand.t1'],
        ]) {
          const a = rect(first);
          const b = rect(second);
          if (a.bottom > b.top && a.top < b.bottom && a.left < b.right && a.right > b.left) {
            result.push(first + ' 与 ' + second + ' 重叠');
          }
        }
        const area = document.getElementById('map-scroll');
        if (document.documentElement.scrollWidth > innerWidth || area.scrollWidth > area.clientWidth) result.push('横向溢出');
        if (Math.round(rect('#keyboard').bottom) > innerHeight) result.push('键盘在屏幕外');
        if (area.clientHeight && area.clientHeight < 180) result.push('合拍图可读区域太小');
        return result;
      });
      assert.deepEqual(problems, [], view + ' ' + width + ' × ' + height + ' ' + problems.join('、'));
      if (width === 1366 || width === 390) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: dir + '/' + view + '-' + width + '.png' });
      }
    }
    console.log('通过 · ' + view + ' 在 ' + sizes.length + ' 种屏幕尺寸下无重叠或横向溢出');
  }
  await page.goto(url.href);
  await page.waitForSelector('.map-cell.current');
  assert.equal(await page.isVisible('#keyboard'), false);
  await checkLayout('合拍图');
  await page.click('#btn-keys');
  assert.equal(await page.isVisible('#keyboard'), true);
  for (const [width, height] of [[844, 390], [780, 360]]) {
    await page.setViewportSize({ width, height });
    assert.ok(await page.locator('#map-scroll').evaluate((el) => el.clientHeight >= 180));
    await page.locator('#keyboard').scrollIntoViewIfNeeded();
    assert.ok(await page.locator('#keyboard').evaluate((el) => el.getBoundingClientRect().top < innerHeight));
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#btn-keys');
  await page.waitForTimeout(550);
  await page.click('#btn-sheet');
  assert.equal(await page.isVisible('#keyboard'), true);
  await page.waitForFunction(() => {
    const box = document.querySelector('#score-host').getBoundingClientRect();
    const cursor = document.querySelector('.cursor').getBoundingClientRect();
    return cursor.height > 0 && cursor.top >= box.top && cursor.bottom <= box.bottom;
  }, null, { timeout: 750 });
  await checkLayout('选段五线谱');
  await page.click('#btn-region-clear');
  await checkLayout('全曲五线谱');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(600);
  await page.click('#btn-start');
  await page.waitForTimeout(200);
  await page.screenshot({ path: dir + '/score.png' });

  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  const layouts = async () => (await client.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
  const before = await layouts();
  const result = await page.evaluate(() => {
    const dots = () => document.querySelectorAll('#score-host .jianpu-dot').length;
    const initial = dots();
    window.__schwingt.view.render();
    const colors = [0, 1].map((i) => getComputedStyle(document.querySelector(`.osmd-staffline[id$="-${i}"] .number-label text`)).fill);
    return { initial, dots: dots(), colors };
  });
  const count = (await layouts()) - before;
  assert.ok(result.dots > 0 && result.initial === result.dots);
  assert.notEqual(...result.colors);
  assert.ok(count < result.dots / 4, '画高低音点时频繁触发布局');
  console.log(`通过 · 重绘保留 ${result.dots} 个高低音点，左右手分色，Chrome 布局 ${count} 次`);
  for (const name of ['library', 'lyrics', 'solo-metro', 'midi', 'history']) {
    await page.click('#btn-' + name);
    await page.locator('#' + name + '[open]').screenshot({ path: dir + '/' + name + '.png' });
    await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors, []);
  console.log('通过 · 五个弹窗正常打开，浏览器未报告脚本错误');
} finally {
  await browser.close();
}
