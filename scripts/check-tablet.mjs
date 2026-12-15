// 默认使用 Chrome。安装了 Playwright WebKit 后可在网址后加 webkit。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright-core';

const base = process.argv[2] || 'http://localhost:5173/';
const engine = process.argv[3] || 'chrome';
const browser = engine === 'webkit' ? await webkit.launch() :
  await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
const dir = 'e2e-out/ipad/' + engine;
mkdirSync(dir, { recursive: true });
try {
  const page = await browser.newPage({
    ...devices['iPad Pro 11'], viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  // 模拟触屏浏览器不支持外接琴的情况。
  await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'requestMIDIAccess'));
  const tap = (selector) => page.tap(selector);
  const keys = async (shown) => {
    assert.equal(await page.isVisible('#keyboard'), shown);
    assert.equal(await page.getAttribute('#btn-keys', 'aria-expanded'), String(shown));
  };
  const ready = () => page.waitForSelector('.map-cell.current');
  const snap = (name) => page.screenshot({ path: dir + '/' + name + '.png' });
  const layout = () => page.evaluate(() => {
    const el = (s) => document.querySelector(s);
    const rect = (s) => el(s).getBoundingClientRect();
    const panel = el('#map-scroll');
    const pos = rect('.map-cell.current');
    return {
      overflow: Math.max(document.documentElement.scrollWidth - innerWidth, panel.scrollWidth - panel.clientWidth),
      height: panel.clientHeight, extra: panel.scrollHeight - panel.clientHeight,
      visible: pos.top >= rect('#map-scroll').top - 1 && pos.bottom <= rect('#map-scroll').bottom + 1,
    };
  });

  await page.goto(new URL('?score=fanfangxiang-de-zhong-custom&bars=6-9', base).href);
  await ready();
  assert.equal(await page.textContent('#song-title'), '反方向的钟（cc）');
  assert.equal(await page.isVisible('#btn-midi'), false);
  assert.equal(await page.isVisible('#btn-record'), false);
  await keys(false);
  await page.waitForTimeout(600);
  const normal = await layout();
  assert.equal(normal.extra, 0);
  await snap('horizontal');
  await tap('#btn-keys');
  await keys(true);
  assert.ok((await layout()).height < normal.height);
  await page.reload();
  await ready();
  await keys(true);
  await tap('#btn-keys');
  await tap('#btn-sheet');
  await keys(false);
  await tap('#btn-keys');
  await tap('#btn-map');
  await keys(false);
  await page.reload();
  await ready();
  await keys(false);
  await tap('#btn-sheet');
  await keys(true);
  await tap('#btn-keys');
  await tap('#btn-map');
  console.log('通过 · 触屏默认隐藏琴键，五线谱和合拍图独立记忆');

  await tap('#map-focus');
  assert.ok((await layout()).height > normal.height);
  assert.equal(await page.isVisible('.bar-main'), false);
  await tap('.map-cell[data-beat="12"]');
  await page.waitForSelector('.map-cell.current[data-beat="12"]');
  for (const [width, height] of [[1024, 690], [834, 1194], [744, 1024], [656, 944], [507, 768], [1194, 834]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(520);
    const current = await layout();
    assert.ok(current.visible && current.overflow <= 0, width + ' ' + JSON.stringify(current));
    assert.equal(await page.getAttribute('.map-cell.current', 'data-beat'), '12');
    if (width >= 744) assert.equal(current.extra, 0, String(width));
    if (width === 834 || width === 1194 || width === 507) await snap('focus-' + width);
  }
  await tap('#map-focus');
  assert.equal(await page.isVisible('.bar-main'), true);
  console.log('通过 · 横竖屏与分屏切换、专注练习、定位第 9 小节');

  await tap('[data-span="1"]');
  await tap('#map-prev');
  await tap('#map-half-speed');
  await tap('#btn-countin');
  if (engine === 'chrome') await page.waitForFunction(() => window.__schwingt.piano.loaded);
  await tap('#map-play');
  await page.waitForFunction(() => Number(document.querySelector('.map-cell.current').dataset.beat) > 0);
  if (engine === 'chrome') assert.equal(await page.evaluate(() => window.__schwingt.piano.ctx?.state), 'running');
  await tap('#map-play');
  await tap('#btn-wait');
  await keys(true);
  const target = await page.evaluate(() => window.__schwingt.wait.target.keys);
  for (const key of target) await tap('#keyboard [data-midi="' + key + '"]');
  assert.equal(await page.evaluate(() => window.__schwingt.wait.completed), 1);
  await tap('#btn-wait');
  await keys(false);
  await tap('#btn-library');
  assert.equal(await page.locator('#library-list li').count(), 5);
  assert.equal(await page.textContent('.library-open.current strong'), '反方向的钟（cc）');
  await snap('library');
  await tap('#btn-library-close');
  await tap('#btn-region-clear');
  await keys(false);
  await tap('#btn-start');
  await page.waitForTimeout(400);
  await tap('#btn-select');
  const points = await page.evaluate(() => {
    const host = document.querySelector('.sheet-osmd').getBoundingClientRect();
    return window.__schwingt.view.boxes.slice(0, 2).map((box) =>
      [host.left + box.x + box.w / 2, host.top + box.top + box.height / 2]);
  });
  for (const point of points) await page.touchscreen.tap(...point);
  await ready();
  assert.equal(await page.locator('.map-bar').count(), 2);
  await keys(false);
  assert.deepEqual(errors, []);
  console.log('通过 · 触摸选段和播放、等我弹临时展开与收起、曲名和曲库');
} finally {
  await browser.close();
}
