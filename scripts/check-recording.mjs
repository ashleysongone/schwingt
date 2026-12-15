// 用临时 Chrome 会话测试。模拟输入端口，在浏览器私有文件夹里实际写入并读回文件，不动练琴人的目录。
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { unzipSync } from 'fflate';

const url = new URL('?score=fanfangxiang-de-zhong-custom&bars=22-37', process.argv[2] ?? 'http://localhost:5173/');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const dir = 'e2e-out/practice';
mkdirSync(dir, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(9000);
  await page.addInitScript(() => {
    const midi = new EventTarget();
    const input = { id: 'piano', name: 'Roland Digital Piano', state: 'connected', connection: 'open', open: async () => input };
    midi.inputs = new Map([['piano', input], ['other', { ...input, id: 'other', name: 'Other' }]]);
    navigator.requestMIDIAccess = async () => midi;
    window.sendNotes = (events, id = 'piano') => {
      const start = performance.now();
      for (const [ms, ...data] of events) midi.inputs.get(id).onmidimessage({ data: new Uint8Array(data), timeStamp: start + ms });
    };
    window.disconnectPiano = () => {
      input.state = 'disconnected';
      midi.dispatchEvent(new Event('statechange'));
    };
    window.showDirectoryPicker = async () => {
      if (window.cancelPicker) throw new DOMException('cancel', 'AbortError');
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle('练琴测试', { create: true });
    };
    const original = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      if (window.writeFailure && this.name.endsWith('.json')) throw new DOMException('denied', 'NotAllowedError');
      return original.apply(this, args);
    };
  });
  const ready = () => page.waitForFunction(() => window.__schwingt?.region?.from === 21 && !document.querySelector('#btn-record').disabled);
  const start = async () => {
    await page.keyboard.press('r');
    await page.waitForSelector('#btn-record[aria-pressed=true]:enabled');
  };
  const stop = async () => {
    await page.click('#btn-record');
    await page.waitForSelector('#btn-record[aria-pressed=false]:enabled');
  };
  const files = () => page.evaluate(async () => {
    const result = [];
    async function scan(dir) {
      for await (const file of dir.values()) {
        if (file.kind === 'directory') await scan(file);
        else if (file.name.endsWith('.json')) {
          const take = JSON.parse(await (await file.getFile()).text());
          const mid = await (await dir.getFileHandle(take.midiFile)).getFile();
          if (await mid.slice(0, 4).text() !== 'MThd') throw new Error('MIDI 文件头错误');
          result.push(take);
        }
      }
    }
    await scan(await navigator.storage.getDirectory());
    return result.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  });
  const notes = [[0, 144, 72, 59], [23, 176, 64, 38], [40, 176, 64, 124], [820, 128, 72, 71], [1000, 176, 64, 0]];
  const send = () => page.evaluate((events) => window.sendNotes(events), notes);
  await page.goto(url.href);
  await ready();
  await page.evaluate(() => window.cancelPicker = true);
  await page.click('#btn-record');
  await page.waitForSelector('#btn-record[aria-pressed=false]:enabled');
  await page.evaluate(() => window.cancelPicker = false);
  await start();
  await page.evaluate(() => window.sendNotes([[0, 144, 45, 72]], 'other'));
  await stop();
  assert.equal((await files()).length, 0);
  await start();
  await send();
  await page.waitForFunction(() => document.querySelector('#record-time').textContent.includes('1 音'));
  await page.screenshot({ path: dir + '/record.png' });
  await stop();
  const [first] = await files();
  assert.deepEqual(first.events.map(([t, ...rest]) => [t - first.events[0][0], ...rest]), notes);
  assert.deepEqual(first.score.bars, [22, 37]);
  assert.equal(first.score.section, '副歌');
  assert.equal(first.score.sha256.length, 64);
  assert.equal(first.noteCount, 1);
  assert.equal(first.interrupted, false);
  console.log('通过 · 取消、空记录、多端口隔离、快捷键、曲谱版本、原始时间和踏板、成对落盘');

  await page.click('#btn-history');
  await page.getByRole('button', { name: '☆ 收藏' }).click();
  await page.getByText('已保存', { exact: true }).waitFor();
  await page.selectOption('#history-list select', '待复盘');
  await page.waitForFunction(() => !document.querySelector('#history-list li').inert);
  const [marked] = await files();
  assert.equal(marked.favorite, true);
  assert.equal(marked.mark, '待复盘');
  await page.getByRole('button', { name: '回放', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.take-progress strong')?.textContent.includes('1'));
  await page.screenshot({ path: dir + '/history.png' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.take-progress', { state: 'detached' });
  console.log('通过 · 收藏、标记、简谱回放、关闭停止');

  await start();
  await send();
  await page.reload();
  await ready();
  await page.click('#btn-history');
  await page.getByRole('button', { name: '恢复并保存' }).click();
  await page.getByText('已保存', { exact: true }).waitFor();
  const recovered = await files();
  assert.equal(recovered.length, 2);
  assert.equal(recovered[0].interrupted, true);
  assert.equal(recovered[0].events.length, notes.length);
  await page.check('#history-stars');
  assert.equal(await page.locator('#history-list li').count(), 1);
  await page.click('#btn-history-close');
  console.log('通过 · 刷新后恢复、选中目录和收藏持久化');

  await start();
  await send();
  await page.evaluate(() => window.writeFailure = true);
  await stop();
  assert.match(await page.innerText('#btn-history'), /待保存/);
  await page.click('#btn-history');
  await page.evaluate(() => window.writeFailure = false);
  await page.getByRole('button', { name: '补存文件' }).click();
  await page.getByText('已保存', { exact: true }).waitFor();
  assert.equal((await files()).length, 3);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('下载', { exact: true }).first().click()]);
  const contents = unzipSync(readFileSync(await download.path()));
  assert.equal(Object.keys(contents).length, 2);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.screenshot({ path: dir + '/tablet.png' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.click('#btn-history-close');
  await page.click('#map-span [data-span="1"]');
  await page.click('#map-next');
  await page.click('#map-span [data-span="second"]');
  await start();
  await page.selectOption('#map-start', '24');
  assert.equal(await page.inputValue('#map-start'), '22');
  await send();
  await page.evaluate(() => window.disconnectPiano());
  await page.waitForSelector('#btn-record[aria-pressed=false]:enabled');
  const all = await files();
  assert.equal(all.length, 4);
  assert.equal(all[0].interrupted, true);
  assert.deepEqual(all[0].score.bars, [23, 23]);
  assert.equal(all[0].score.section, '副歌');
  assert.equal(all[0].score.half, 'second');
  assert.match(all[0].midiFile, /小节后半/);
  assert.deepEqual(errors, []);
  console.log('通过 · 写入失败、重试、备份下载、平板布局、断开自动收尾');
} finally {
  await browser.close();
}
