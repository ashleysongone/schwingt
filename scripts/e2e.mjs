// 用本机的 Edge 无界面跑一遍主要功能，并截图。
// 用法：先 npm run dev，再 node scripts/e2e.mjs [网址] [截图目录]
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const outDir = process.argv[3] ?? 'e2e-out';
mkdirSync(outDir, { recursive: true });

const results = [];
let failed = 0;
function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —  ${detail}` : ''}`);
  if (!ok) failed++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 默认用本机的 Edge；设了 E2E_BROWSER 就用它指的浏览器程序
const browser = await chromium.launch({
  ...(process.env.E2E_BROWSER ? { executablePath: process.env.E2E_BROWSER } : { channel: 'msedge' }),
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__schwingt?.view?.isLoaded && window.__schwingt.timeline, null, {
  timeout: 60000,
});
const loadMs = Date.now() - t0;

/** 从曲库里打开一首自带的曲子 */
async function openFromLibrary(title) {
  await page.click('#btn-library');
  await page.waitForSelector('#library[open]');
  await page.evaluate((t) => {
    const items = Array.from(document.querySelectorAll('#library-list .library-open'));
    items.find((b) => b.querySelector('strong').textContent === t).click();
  }, title);
  await page.waitForFunction(
    (t) => document.getElementById('busy').hidden && window.__schwingt.score?.title === t && window.__schwingt.view.isLoaded,
    title,
    { timeout: 60000 },
  );
  await sleep(300);
}

/** 导入测试用的小曲子（它不在自带曲库里） */
const demoFile = resolve(dirname(fileURLToPath(import.meta.url)), '../tests/fixtures/twinkle.musicxml');
async function openDemo() {
  await page.setInputFiles('#file', demoFile);
  await page.waitForFunction(
    () => document.getElementById('busy').hidden && window.__schwingt.score?.title === '小星星' && window.__schwingt.view.isLoaded,
    null,
    { timeout: 60000 },
  );
  await sleep(300);
}

// 下面的基本功能都在这首小曲子上测
await openDemo();

// ---------- 打开后的状态 ----------
const info = await page.evaluate(() => {
  const s = window.__schwingt;
  const tl = s.timeline;
  let missing = 0;
  const missingSamples = [];
  for (const b of tl.steps) {
    const loc = tl.locate(b);
    if (!s.view.hasStep(loc.measure, loc.offset)) {
      missing++;
      if (missingSamples.length < 5) missingSamples.push([loc.measure, loc.offset]);
    }
  }
  return {
    title: s.score.title,
    measures: s.score.measures.length,
    notes: s.score.notes.length,
    tracks: s.score.tracks.map((t) => t.name),
    total: tl.total,
    steps: tl.steps.length,
    viewSteps: s.view.stepCount(),
    missing,
    missingSamples,
    orderMismatch: s.orderMismatch,
    svg: document.querySelectorAll('#score-host svg').length,
    lyricTexts: Array.from(document.querySelectorAll('#score-host svg text')).filter((t) =>
      // 默认的唱名方式是简谱数字
      /^[♯♭]*[1-7]$/.test(t.textContent.trim()),
    ).length,
    keys: document.querySelectorAll('#keyboard .key').length,
    hands: Array.from(document.querySelectorAll('#hands .hand-name')).map((e) => e.textContent),
    cursorHidden: document.querySelector('.cursor').hidden,
  };
});
console.log('打开耗时(ms):', loadMs);
console.log(JSON.stringify(info, null, 1));
check('谱面已渲染', info.svg >= 1);
check('两只手的控件', info.hands.length === info.tracks.length, info.hands.join(','));
check('时间线上每个音符位置都能在谱面上定位', info.missing === 0, `缺 ${info.missing} 个 ${JSON.stringify(info.missingSamples)}`);
check('反复展开与谱面库一致', info.orderMismatch === false);
check('唱名已标在谱面上', info.lyricTexts > 0, `${info.lyricTexts} 个`);

await sleep(400);
await page.screenshot({ path: join(outDir, '01-opened.png') });
const cursorBox = await page.evaluate(() => {
  const r = document.querySelector('.cursor').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, hidden: document.querySelector('.cursor').hidden };
});
check('光标显示在谱面上', !cursorBox.hidden && cursorBox.h > 40, JSON.stringify(cursorBox));

// ---------- 逐拍步进 ----------
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
await sleep(150);
const stepped = await page.evaluate(() => {
  const s = window.__schwingt;
  return {
    beat: s.player.beat,
    expect: s.timeline.steps[3],
    on: Array.from(document.querySelectorAll('#keyboard .key.on')).map((k) => `${k.dataset.midi}:${k.textContent}`),
    sing: Array.from(document.querySelectorAll('.sing-hand .syl')).map((e) => e.textContent),
  };
});
check('→ 键前进三个音', Math.abs(stepped.beat - stepped.expect) < 1e-6, JSON.stringify(stepped));
check('键盘上亮起当前的键', stepped.on.length > 0, stepped.on.join(' '));
await page.screenshot({ path: join(outDir, '02-stepped.png') });
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('Home');

// ---------- 播放：预备拍、前进、暂停 ----------
await page.evaluate(() => window.__schwingt.player.seek(0));
await page.click('#btn-play');
await sleep(700);
const during = await page.evaluate(() => {
  const s = window.__schwingt;
  return { playing: s.player.playing, count: s.player.countInBeat, beat: s.player.beat, countShown: !document.getElementById('count').hidden };
});
check('预备拍期间显示数拍、光标停在开头', during.playing && during.count > 0 && during.beat === 0 && during.countShown, JSON.stringify(during));
await page.screenshot({ path: join(outDir, '03-count-in.png') });
// 70% 速度下每拍约 0.857 秒，四拍预备拍约 3.4 秒
await sleep(4300);
const after = await page.evaluate(() => {
  const s = window.__schwingt;
  return { playing: s.player.playing, count: s.player.countInBeat, beat: s.player.beat, ctx: s.piano.ctx.state, loaded: s.piano.loaded };
});
check('预备拍结束后开始往前走', after.playing && after.count === 0 && after.beat > 0.3, JSON.stringify(after));
await page.screenshot({ path: join(outDir, '04-playing.png') });
await page.keyboard.press('Space');
await sleep(100);
const paused = await page.evaluate(() => ({ playing: window.__schwingt.player.playing, beat: window.__schwingt.player.beat }));
check('空格暂停', !paused.playing && paused.beat > 0, JSON.stringify(paused));

// ---------- 只让电脑弹一只手 ----------
await page.click('#hands .hand.t0 .seg button:nth-child(2)');
const muted = await page.evaluate(() => Array.from(window.__schwingt.player.muted));
check('右手切到“我来弹”后静音', muted.length === 1 && muted[0] === 0, JSON.stringify(muted));
await page.click('#hands .hand.t0 .seg button:nth-child(1)');

// ---------- 选段循环 ----------
const boxes = await page.evaluate(() => {
  const host = document.querySelector('.sheet-osmd').getBoundingClientRect();
  return window.__schwingt.view.boxes.map((b) => b && { x: host.x + b.x + b.w / 2, y: host.y + b.top + b.height / 2 });
});
await page.click('#btn-select');
await page.mouse.click(boxes[1].x, boxes[1].y);
await sleep(100);
await page.screenshot({ path: join(outDir, '05-selecting.png') });
await page.mouse.click(boxes[2].x, boxes[2].y);
await sleep(200);
const region = await page.evaluate(() => {
  const s = window.__schwingt;
  return {
    region: s.region,
    loop: s.player.loop,
    total: s.timeline.total,
    chip: document.getElementById('region-text').textContent,
    boxes: document.querySelectorAll('.loop-box').length,
    beat: s.player.beat,
  };
});
check('选出第 2–3 小节并自动打开循环', region.region?.from === 1 && region.region?.to === 2 && region.loop && region.total === 8, JSON.stringify(region));
check('选完自动显示两小节简谱合拍图', await page.isVisible('#beat-map') && await page.locator('.map-bar').count() === 2);
await page.screenshot({ path: join(outDir, '06-region.png') });

// 关掉预备拍，把速度拉到 120%，看循环能不能回到开头
await page.click('#btn-countin');
await page.evaluate(() => {
  const el = document.getElementById('tempo');
  el.value = '120';
  el.dispatchEvent(new Event('input'));
});
await page.click('#btn-play');
const seen = [];
for (let i = 0; i < 26; i++) {
  await sleep(250);
  seen.push(await page.evaluate(() => window.__schwingt.player.beat));
}
let wraps = 0;
for (let i = 1; i < seen.length; i++) if (seen[i] < seen[i - 1] - 1) wraps++;
check('循环段播完回到开头继续', wraps >= 1, `回头 ${wraps} 次，位置 ${seen.map((b) => b.toFixed(1)).join(' ')}`);
await page.keyboard.press('Space');
await page.click('#btn-region-clear');
const cleared = await page.evaluate(() => ({ region: window.__schwingt.region ?? null, total: window.__schwingt.timeline.total, loop: window.__schwingt.player.loop }));
check('取消选段后恢复全曲', cleared.region === null && cleared.total === info.total && !cleared.loop, JSON.stringify(cleared));
await page.click('#btn-countin');

// ---------- 唱名方式、单手唱名 ----------
await page.selectOption('#label-mode', 'number');
await page.waitForFunction(() => document.getElementById('busy').hidden);
await sleep(200);
const numbers = await page.evaluate(
  () => Array.from(document.querySelectorAll('#score-host svg text')).filter((t) => /^[1-7][\u0307\u0323]*$/.test(t.textContent.trim())).length,
);
check('切换到简谱数字', numbers > 20, `${numbers} 个`);
await page.click('#hands .hand.t1 .toggle');
await page.waitForFunction(() => document.getElementById('busy').hidden);
await sleep(200);
await page.screenshot({ path: join(outDir, '07-number-right-only.png') });
await page.click('#hands .hand.t1 .toggle');
await page.selectOption('#label-mode', 'fixed');
await page.waitForFunction(() => document.getElementById('busy').hidden);

// ---------- 曲库 ----------
await page.click('#btn-library');
await sleep(200);
await page.screenshot({ path: join(outDir, '08-library.png') });
const lib = await page.evaluate(() => document.querySelectorAll('#library-list .library-open').length);
check('曲库里列出曲子', lib >= 1, `${lib} 首`);
await page.click('#btn-library-close');

// ---------- 曲库里的曲子 ----------
for (const [title, slug] of [
  ['晴天', 'qingtian'],
  ['The Truth That You Leave', 'truth'],
  ['反方向的钟（专属编配）', 'fanfangxiang-custom'],
  ['夜间巡航 × 爱乐之城 × 诀别书（串烧）', 'medley'],
  ['归航 · 钢琴独奏（夜间巡航 × 爱乐之城 × 诀别书）', 'medley-solo'],
]) {
  await openFromLibrary(title);
  const song = await page.evaluate(() => {
    const s = window.__schwingt;
    const tl = s.timeline;
    let missing = 0;
    for (const b of tl.steps) {
      const loc = tl.locate(b);
      if (!s.view.hasStep(loc.measure, loc.offset)) missing++;
    }
    const keys = [];
    s.score.measures.forEach((m) => {
      if (keys[keys.length - 1]?.fifths !== m.fifths) keys.push({ at: m.number, fifths: m.fifths });
    });
    return {
      sheetTitle: Array.from(document.querySelectorAll('#score-host svg text')).some((t) => t.textContent.trim() === s.score.title),
      composer: s.score.composer,
      measures: s.score.measures.length,
      perHand: s.score.tracks.map((t) => s.score.notes.filter((n) => n.track === t.index).length),
      minutes: +(tl.secAt(tl.total) / 60).toFixed(2),
      keys,
      missing,
    };
  });
  check(`《${title}》能从曲库打开并定位`, song.missing === 0 && song.sheetTitle && song.perHand.every((n) => n > 0), JSON.stringify(song));
  await page.screenshot({ path: join(outDir, `11-${slug}.png`) });
  await page.click('#hands .hand.t0 .seg button:nth-child(2)');
  const startBeat = await page.evaluate(() => window.__schwingt.player.beat);
  await page.click('#btn-countin');
  await page.click('#btn-play');
  await sleep(1500);
  const moved = await page.evaluate(() => ({ beat: window.__schwingt.player.beat, playing: window.__schwingt.player.playing }));
  check(`《${title}》右手静音后能播放`, moved.playing && moved.beat > startBeat + 0.5, JSON.stringify(moved));
  await page.keyboard.press('Space');
  await page.click('#btn-countin');
}

// ---------- 歌词 ----------
// 谱子里标了歌词位置的曲子才有“歌词”按钮；这里贴一串占位的字，看它们有没有写到旋律下面
await openFromLibrary('反方向的钟（专属编配）');
const countWords = () => page.evaluate(() => Array.from(document.querySelectorAll('#score-host svg text')).filter((t) => t.textContent.trim() === '啦').length);
check('标了歌词位置的谱子有“歌词”按钮', await page.isVisible('#btn-lyrics'));
await page.click('#btn-lyrics');
await page.waitForSelector('#lyrics[open]');
const need = Number(await page.textContent('#lyrics-need'));
await page.fill('#lyrics-text', '说明：这一行不算\n' + '啦'.repeat(200));
const status = await page.textContent('#lyrics-status');
await page.click('#btn-lyrics-save');
await page.waitForFunction(() => !document.getElementById('lyrics').open && document.getElementById('busy').hidden);
await sleep(300);
const shown = await countWords();
check('贴进去的歌词按字写到旋律下面', need === 162 && shown > 250, `用得上 ${need} 个字，谱面上写了 ${shown} 处；${status}`);
await page.screenshot({ path: join(outDir, '12-lyrics.png') });
await page.click('#btn-lyrics');
await page.waitForSelector('#lyrics[open]');
await page.click('#btn-lyrics-clear');
await page.click('#btn-lyrics-save');
await page.waitForFunction(() => !document.getElementById('lyrics').open && document.getElementById('busy').hidden);
await sleep(300);
check('清空后歌词从谱面上去掉', (await countWords()) === 0);
await openDemo();
check('没标歌词位置的谱子不显示“歌词”按钮', !(await page.isVisible('#btn-lyrics')));

// ---------- 单独的节拍器 ----------
await page.click('#btn-solo-metro');
await page.waitForSelector('#solo-metro[open]');
await page.fill('#solo-bpm', '150');
await page.dispatchEvent('#solo-bpm', 'change');
await page.selectOption('#solo-beats', '3');
await page.click('#btn-solo-toggle');
await sleep(1300);
const soloOn = await page.evaluate(() => ({
  running: window.__schwingt.solo.running,
  bpm: window.__schwingt.solo.bpm,
  dots: document.querySelectorAll('#solo-dots i').length,
  lit: document.querySelectorAll('#solo-dots i.now').length,
  button: document.getElementById('btn-solo-toggle').textContent,
  playing: window.__schwingt.player.playing,
}));
check('打拍子：不播放曲子也在响，灯跟着拍子亮', soloOn.running && soloOn.bpm === 150 && soloOn.dots === 3 && soloOn.lit === 1 && soloOn.button === '停止' && !soloOn.playing, JSON.stringify(soloOn));
await page.screenshot({ path: join(outDir, '13-solo-metronome.png') });
await page.click('#btn-solo-match');
const soloMatch = await page.evaluate(() => ({ bpm: window.__schwingt.solo.bpm, beats: window.__schwingt.solo.perBar, tip: document.getElementById('solo-tip').textContent }));
check('打拍子：能设成这首曲子的速度和拍号', soloMatch.beats === 4 && soloMatch.tip.includes(String(soloMatch.bpm)), JSON.stringify(soloMatch));
await page.click('#btn-solo-close');
const soloKept = await page.evaluate(() => window.__schwingt.solo.running && document.getElementById('btn-solo-metro').classList.contains('on'));
check('打拍子：关掉窗口拍子不停', soloKept);
await page.keyboard.press('Space');
await sleep(400);
const soloYield = await page.evaluate(() => ({ solo: window.__schwingt.solo.running, playing: window.__schwingt.player.playing }));
check('打拍子：开始播放曲子时自动停下', !soloYield.solo && soloYield.playing, JSON.stringify(soloYield));
await page.keyboard.press('Space');
await sleep(200);

// ---------- 平板尺寸 ----------
await page.setViewportSize({ width: 1024, height: 768 });
await sleep(900);
await page.screenshot({ path: join(outDir, '09-tablet.png') });
// ---------- 等我弹（等待模式），用假的琴信号 ----------
await page.click('#btn-wait');
const waitStart = await page.evaluate(() => {
  const s = window.__schwingt;
  return { index: s.wait.index, keys: s.wait.target.keys, beat: s.player.beat, at: s.wait.target.beat, due: document.querySelectorAll('.key.due').length };
});
check('打开等我弹：光标停在要弹的音上，要按的键描了边', waitStart.beat === waitStart.at && waitStart.due === waitStart.keys.length, JSON.stringify(waitStart));
const waitWrong = await page.evaluate(() => {
  const s = window.__schwingt;
  const wrongKey = [20, 21, 22].find((k) => !s.wait.target.keys.includes(k));
  s.midi([0x90, wrongKey, 80]);
  const bad = document.querySelectorAll('.key.bad').length;
  s.midi([0x80, wrongKey, 0]);
  return { wrong: s.wait.wrong, index: s.wait.index, bad };
});
check('按错：记一个错音，不往下走', waitWrong.wrong === 1 && waitWrong.index === waitStart.index, JSON.stringify(waitWrong));
const waitHit = await page.evaluate(() => {
  const s = window.__schwingt;
  const keys = [...s.wait.target.keys];
  for (const k of keys) s.midi([0x90, k, 80]);
  for (const k of keys) s.midi([0x90, k, 0]);
  return { index: s.wait.index, beat: s.player.beat, at: s.wait.target?.beat, status: document.querySelector('.wait-status').textContent };
});
check('按对：往下走一步，光标跟过去', waitHit.index === waitStart.index + 1 && waitHit.beat === waitHit.at, JSON.stringify(waitHit));
await page.click('#btn-wait');
check('关掉等我弹', (await page.evaluate(() => document.querySelector('.wait-status').textContent)) === '');

await page.setViewportSize({ width: 820, height: 1180 });
await sleep(900);
await page.screenshot({ path: join(outDir, '10-tablet-portrait.png') });
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('竖屏平板没有横向溢出', overflow <= 0, `${overflow}px`);

// 练习链接应当优先于上次打开的曲子，按谱面小节号选段，并且等人按播放。
await page.goto(new URL('?score=medley-solo&bars=23-28', url).href);
await page.waitForFunction(() => window.__schwingt?.view.isLoaded && document.getElementById('busy').hidden);
const trial = await page.evaluate(() => {
  const { score, timeline, player } = window.__schwingt;
  return { title: score.title, first: timeline.segments[0].measure, last: timeline.segments.at(-1).measure, loop: player.loop, playing: player.playing };
});
check('从链接直接试弹《归航》转场', trial.title.startsWith('归航') && trial.first === 22 && trial.last === 27 && trial.loop && !trial.playing, JSON.stringify(trial));
check('合拍图在平板上不横向溢出', await page.evaluate(() => {
  const scroll = document.getElementById('map-scroll');
  return scroll.scrollWidth <= scroll.clientWidth && document.documentElement.scrollWidth <= innerWidth;
}));

// ---------- 合拍图拆练和合练 ----------
await page.setViewportSize({ width: 1366, height: 768 });
await page.goto(new URL('?score=fanfangxiang-de-zhong-custom&bars=6-13', url).href);
await page.waitForSelector('.map-cell.current');
const bars = () => page.evaluate(() => window.__schwingt.timeline.segments.map((s) => s.measure + 1).join(','));
const span = (id) => page.click(`#map-span [data-span="${id}"]`);
await span(1);
await page.click('#map-next');
check('单练主歌第 7 小节', await bars() === '7' && (await page.innerText('#map-start option:checked')).includes('主歌'));
await span(2);
check('第 7 小节合并到第 6、7 小节', await bars() === '6,7');
await span(4);
check('主歌前 4 小节按 64 格显示', await bars() === '6,7,8,9' && await page.locator('.map-cell').count() === 64);
await span('all');
check('回到原选段', await bars() === '6,7,8,9,10,11,12,13');
await page.selectOption('#map-start', '17');
await span(2);
await page.waitForSelector('.map-cell.current');
const mapLayout = await page.evaluate(() => {
  const scroll = document.getElementById('map-scroll');
  const cells = document.querySelectorAll('.map-cell');
  return scroll.scrollHeight <= scroll.clientHeight && cells.length === 32 &&
    cells[0].querySelectorAll('.t1 .down i').length === 2 && cells[12].querySelectorAll('.t0 .up i').length === 1 &&
    cells[8].querySelector('.t0').textContent === '753' && cells[10].querySelector('.map-press').textContent === '左';
});
check('第 18、19 小节在笔记本上同屏显示，简谱高低音点与手别正确', mapLayout);
await page.screenshot({ path: join(outDir, '11-beat-map.png') });
await span('second');
await page.click('#map-half-speed');
check('后两拍独立播放，起始处数第三拍，半速', await page.evaluate(() => {
  const { player, timeline } = window.__schwingt;
  return timeline.startOffset === 2 && timeline.total === 2 && player.tempoFactor === .5 &&
    document.querySelector('.map-count').textContent === '三';
}));
await page.click('#map-taps');
await page.evaluate(() => {
  const { piano } = window.__schwingt;
  const tap = piano.tap.bind(piano);
  window.taps = [];
  piano.tap = (at, left) => { window.taps.push(left); tap(at, left); };
});
await page.click('.map-cell[data-beat="0"]');
await page.waitForFunction(() => window.taps.length > 0);
check('同一只手弹和弦只拍一下', await page.evaluate(() => window.taps.join(',') === 'false,true'));
await page.click('.map-cell[data-beat="0.5"]');
await page.waitForSelector('.map-cell.current[data-beat="0.5"]');
check('点击定位到左手落键', await page.evaluate(() => window.taps.join(',') === 'false,true,true'));
await page.click('#btn-sheet');
check('切回五线谱时恢复钢琴音色', await page.isVisible('#score-host') && await page.evaluate(() => !window.__schwingt.player.taps));
await page.click('#btn-map');
await page.click('#btn-select');
await page.keyboard.press('Escape');
check('取消重选后保留合拍图和位置', await page.isVisible('.map-cell.current[data-beat="0.5"]'));
await page.click('#map-full-speed');
await page.click('#btn-start');
if (await page.isVisible('#btn-countin.on')) await page.click('#btn-countin');
await page.click('#map-play');
await page.waitForFunction(() => Number(document.querySelector('.map-cell.current')?.dataset.beat) >= .5);
check('切到原速后光标随拍桌声移动', await page.evaluate(() => {
  const { player } = window.__schwingt;
  return player.playing && player.tempoFactor === 1 && player.taps && window.taps.length > 3;
}));
await page.click('#map-play');
await page.click('#map-piano');
await page.click('#btn-start');
await page.click('#btn-wait');
await page.evaluate(() => {
  const s = window.__schwingt;
  const keys = [...s.wait.target.keys];
  for (const k of keys) s.midi([0x90, k, 80]);
  for (const k of keys) s.midi([0x80, k, 0]);
});
await page.waitForSelector('.map-cell.current[data-beat="0.5"]');
check('后两拍等我弹，和弦按齐后光标到下一次落键', await page.evaluate(() => window.__schwingt.wait.index === 1));
await page.click('#btn-region-clear');
check('清除半小节选段后显示整首五线谱', !await page.isVisible('#beat-map') && await page.isVisible('#score-host') &&
  await page.evaluate(() => window.__schwingt.timeline.total === 68 * 4));

check('浏览器控制台没有报错', logs.filter((l) => !/AudioContext/.test(l)).length === 0, logs.slice(0, 6).join(' | '));

console.log(results.join('\n'));
if (logs.length) console.log('控制台：\n' + logs.slice(0, 20).join('\n'));
await browser.close();
process.exit(failed ? 1 : 0);
