import './style.css';
import { Piano } from './audio/piano';
import { Player } from './audio/player';
import { listScores, loadScoreFile, removeImported, saveImported, LibraryItem, ScoreFile } from './io/library';
import { describeMidi, decodeMidi, MidiInput } from './io/midiInput';
import { interpret, OpenedScore } from './io/open';
import { practiceRegion, Span } from './model/beatMap';
import { spell } from './model/fromMidi';
import { withLabels } from './model/labels';
import { addLyrics, lyricLength, lyricSlots, lyricTokens } from './model/lyrics';
import { unroll } from './model/sequence';
import { keyName, labelFor, LABEL_MODES, LabelMode } from './model/solfege';
import { Region, Timeline } from './model/timeline';
import { Score } from './model/types';
import { WaitSession, waitSteps } from './model/waitMode';
import { clampBpm, Metronome } from './audio/metronome';
import { BeatMapView } from './view/beatMap';
import { ActiveKey, Keyboard } from './view/keyboard';
import { icon, mountIcons } from './view/icons';
import { showLabels } from './view/jianpu';
import { ScoreView } from './view/scoreView';
import { Practice } from './view/practice';

// ---------- 设置 ----------

interface Settings {
  /** 速度，原速的百分比 */
  tempo: number;
  metronome: boolean;
  countIn: boolean;
  /** 单独的节拍器：每分钟几拍、每小节几拍（0 是不分强弱） */
  soloBpm: number;
  soloBeats: number;
  labelMode: LabelMode;
  /** 关掉唱名的谱表 */
  labelsOff: number[];
  zoom: number;
  /** 五线谱和合拍图各自记住是否展开琴键，未设置时用本机默认值。 */
  sheetKeys?: boolean;
  mapKeys?: boolean;
  lastScore?: string;
}

const SETTINGS_KEY = 'schwingt.settings.v1';
const DEFAULTS: Settings = {
  tempo: 70,
  metronome: false,
  countIn: true,
  soloBpm: 80,
  soloBeats: 4,
  labelMode: 'number',
  labelsOff: [],
  zoom: 1,
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    // 读不到就用默认值
  }
  return { ...DEFAULTS };
}

const settings = loadSettings();
const touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches;

function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 无痕模式等情况下存不了，不影响使用
  }
}

// ---------- 歌词 ----------
// 歌词是使用者自己贴进来的，按曲子存在本机，不进谱子文件

const LYRICS_KEY = 'schwingt.lyrics.v1';

function loadLyrics(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LYRICS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, string>;
  } catch {
    // 读不到就当没有
  }
  return {};
}

const lyricsById = loadLyrics();
/** 从 public/lyrics 里读到的歌词，按曲子记着；浏览器里贴过的优先 */
const lyricsFromFile: Record<string, string> = {};
const lyricsOf = (id: string | undefined): string | undefined => (id ? (lyricsById[id] ?? lyricsFromFile[id]) : undefined);

/**
 * 自带曲库的曲子，去 lyrics/<id>.txt 找一份歌词。这个文件夹是使用者自己放的，不进仓库；
 * 开着开发服务时别的设备也读得到，不用每台设备各贴一次。
 */
async function fetchLyricsFile(id: string): Promise<void> {
  if (!id.startsWith('builtin:') || id in lyricsFromFile) return;
  try {
    const res = await fetch(`lyrics/${encodeURIComponent(id.slice('builtin:'.length))}.txt`);
    // 开发服务对不存在的文件会回一张网页，只认纯文本
    const text = res.ok && (res.headers.get('content-type') ?? '').startsWith('text/plain') ? (await res.text()).trim() : '';
    if (text) lyricsFromFile[id] = text;
  } catch {
    // 没有这个文件就算了
  }
}

function saveLyrics(): void {
  try {
    localStorage.setItem(LYRICS_KEY, JSON.stringify(lyricsById));
  } catch {
    // 存不了时这次照样显示，只是下次打开要重新贴
  }
}

// ---------- 界面元素 ----------

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

const scoreHost = $('score-host');
const emptyEl = $('empty');
const countEl = $('count');
const hintEl = $('hint');
const busyEl = $('busy');
const busyText = $('busy-text');
const singEl = $('sing');
const btnKeys = $('btn-keys');
const keysEl = $('keyboard');
const btnFocus = $('map-focus');
const infoEl = $('info');
const handsEl = $('hands');
const titleEl = $('song-title');
const tempoInput = $<HTMLInputElement>('tempo');
const progress = $('playing-progress');
const iconPlay = $('icon-play');
const iconPause = $('icon-pause');
const btnMetro = $('btn-metro');
const btnCountIn = $('btn-countin');
const btnSelect = $('btn-select');
const btnLoop = $('btn-loop');
const regionChip = $('region-chip');
const regionText = $('region-text');
const labelModeSelect = $<HTMLSelectElement>('label-mode');
const libraryDialog = $<HTMLDialogElement>('library');
const libraryList = $('library-list');
const fileInput = $<HTMLInputElement>('file');
const btnLyrics = $('btn-lyrics');
const lyricsDialog = $<HTMLDialogElement>('lyrics');
const lyricsText = $<HTMLTextAreaElement>('lyrics-text');
const lyricsStatus = $('lyrics-status');
const btnWait = $('btn-wait');
const btnMidi = $('btn-midi');
const midiDialog = $<HTMLDialogElement>('midi');
const soloDialog = $<HTMLDialogElement>('solo-metro');
const btnSolo = $('btn-solo-metro');
const btnSoloToggle = $('btn-solo-toggle');
const soloBpmInput = $<HTMLInputElement>('solo-bpm');
const soloRange = $<HTMLInputElement>('solo-range');
const soloBeats = $<HTMLSelectElement>('solo-beats');
const soloDots = $('solo-dots');
const soloTip = $('solo-tip');
const midiStatus = $('midi-status');
const midiStats = $('midi-stats');
const midiLog = $('midi-log');

// ---------- 状态 ----------

const piano = new Piano();
const player = new Player(piano);
const view = new ScoreView(scoreHost);
const keyboard = new Keyboard(keysEl, (midi) => {
  void piano.resume().then(() => piano.play(midi, piano.now, 0.7, 0.8));
  // 点屏幕上的键也算弹了一下，没接琴时可以这样试等待模式
  noteOn(midi);
  window.setTimeout(() => noteOff(midi), 160);
});
const midiIn = new MidiInput();

let sourceDoc: Document | undefined;
let score: Score | undefined;
let timeline: Timeline | undefined;
let currentId: string | undefined;
let scoreSource: { file: string; sha256?: string } | undefined;
/** 当前的五线谱是从 MIDI 自动转出来的 */
let generated = false;
/** 当前的谱子用得上多少个字的歌词；0 表示谱子里没标歌词位置 */
let lyricRoom = 0;
/** 选出来反复练的小节范围 */
let region: Region | undefined;
let originalRegion: Region | undefined;
let mapOn = false;
let tapSound = false;
let mapFocused = false;
let waitKeys: boolean | undefined;
/** 正在选段：还没点起点时 from 为空 */
let selecting: { from?: number } | undefined;
let orderMismatch = false;
let dirty = true;

interface HandUi {
  auto: HTMLButtonElement;
  me: HTMLButtonElement;
  label: HTMLButtonElement;
  sing: HTMLElement;
  syllable: HTMLElement;
}
const handUi = new Map<number, HandUi>();
const singStatus = h('span', 'sing-status');
const waitStatus = h('span', 'wait-status');

// ---------- 提示 ----------

let hintTimer: number | undefined;

function hint(message: string, opts: { error?: boolean; sticky?: boolean; duration?: number } = {}): void {
  hintEl.textContent = message;
  hintEl.classList.toggle('error', !!opts.error);
  hintEl.hidden = false;
  window.clearTimeout(hintTimer);
  if (!opts.sticky) hintTimer = window.setTimeout(clearHint, opts.duration ?? (opts.error ? 7000 : 2600));
}

function clearHint(): void {
  window.clearTimeout(hintTimer);
  hintEl.hidden = true;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function withBusy<T>(text: string, fn: () => T | Promise<T>): Promise<T> {
  busyText.textContent = text;
  busyEl.hidden = false;
  // 等两帧，让“正在…”先画出来，再做会卡住界面的排版
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    return await fn();
  } finally {
    busyEl.hidden = true;
  }
}

// ---------- 打开谱子 ----------

function measureNumber(index: number): string {
  return score?.measures[index]?.number ?? String(index + 1);
}

function labelTracks(): Set<number> {
  const set = new Set<number>();
  for (const t of score?.tracks ?? []) if (!settings.labelsOff.includes(t.index)) set.add(t.index);
  return set;
}

async function renderScore(): Promise<void> {
  if (!sourceDoc || !score) return;
  const doc = withLabels(sourceDoc, { mode: settings.labelMode, tracks: labelTracks() });
  const words = lyricRoom ? lyricsOf(currentId) : undefined;
  if (words) addLyrics(doc, lyricTokens(words));
  await view.load(doc, generated);
  const mine = unroll(score.measures);
  const theirs = view.measureOrder;
  orderMismatch = mine.length !== theirs.length || mine.some((v, i) => v !== theirs[i]);
  // 只作参考：谱面库自己的展开在个别谱子上会多走一遍跳房子，播放以我们算的为准
  if (orderMismatch) console.info('反复展开的结果和谱面库不一样', { mine, theirs });
  view.setLoop(region?.from, region?.to);
  dirty = true;
}

function rebuildTimeline(keepMeasure?: number): void {
  if (!score) return;
  timeline = new Timeline(score, region);
  const beat = keepMeasure === undefined ? 0 : (timeline.beatOfMeasure(keepMeasure) ?? 0);
  player.setTimeline(timeline, beat);
  resetWait();
}

async function showScore(opened: OpenedScore, id: string, file: ScoreFile, fallbackTitle = ''): Promise<void> {
  const parsed = opened.score;
  if (!parsed.notes.length) throw new Error('谱子里没有音符');
  if (!parsed.title) parsed.title = fallbackTitle || '未命名';

  const digest = await crypto.subtle?.digest('SHA-256', file.data);
  scoreSource = { file: file.name, sha256: digest && Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') };
  player.setTimeline(undefined);
  sourceDoc = opened.doc;
  score = parsed;
  generated = opened.generated;
  currentId = id;
  lyricRoom = lyricLength(lyricSlots(opened.doc));
  if (lyricRoom) await fetchLyricsFile(id);
  updateLyricsButton();
  region = undefined;
  originalRegion = undefined;
  mapOn = tapSound = false;
  mapFocused = false;
  waitKeys = undefined;
  player.taps = false;
  selecting = undefined;
  player.loop = false;
  player.muted.clear();
  // 换了谱子，哪只手归我要重新选，等待模式先关掉
  waitOn = false;
  settings.lastScore = id;
  saveSettings();

  titleEl.textContent = parsed.title;
  $('btn-library').title = parsed.title + ' · 打开曲库';
  document.title = `${parsed.title} · Schwingt`;
  emptyEl.hidden = true;
  buildHands();
  rebuildTimeline();
  let lo = Infinity;
  let hi = -Infinity;
  for (const n of parsed.notes) {
    lo = Math.min(lo, n.midi);
    hi = Math.max(hi, n.midi);
  }
  keyboard.setRange(lo, hi);
  await renderScore();
  scoreHost.scrollTop = 0;
  updateToolbar();
  if (opened.generated) {
    hint(['这份五线谱是从 MIDI 自动转出来的，记谱和正式谱子会有出入', ...opened.warnings].join('；'), {
      duration: opened.warnings.length ? 9000 : 4500,
    });
  } else {
    // 上一首曲子留下的提示不该挂在这一首上
    clearHint();
  }
}

async function openScore(id: string, fallbackTitle = '', composer = ''): Promise<void> {
  try {
    await withBusy('正在打开谱子…', async () => {
      const file = await loadScoreFile(id);
      await showScore(interpret(file.data, file.name, { title: fallbackTitle, composer }), id, file, fallbackTitle);
    });
  } catch (err) {
    console.error(err);
    hint(`打不开这首曲子：${errorText(err)}`, { error: true });
    if (!score) emptyEl.hidden = false;
  }
}

async function importFile(file: File): Promise<void> {
  if (practice.active) return hint('请先结束并保存这次练习，再换谱子');
  try {
    await withBusy('正在导入…', async () => {
      const scoreFile: ScoreFile = { name: file.name, data: await file.arrayBuffer() };
      const opened = interpret(scoreFile.data, scoreFile.name);
      const title = opened.score.title || file.name.replace(/\.[^.]+$/, '');
      let id = `temp:${Date.now()}`;
      try {
        id = await saveImported(title, opened.score.composer, scoreFile);
      } catch (err) {
        console.info('存不进本地曲库，这次只临时打开', err);
      }
      if (libraryDialog.open) libraryDialog.close();
      await showScore(opened, id, scoreFile, title);
    });
  } catch (err) {
    console.error(err);
    hint(`导入失败：${errorText(err)}`, { error: true });
  }
}

// ---------- 左右手 ----------

function buildHands(): void {
  handsEl.replaceChildren();
  singEl.replaceChildren();
  handUi.clear();
  if (!score) return;
  // 屏幕上从左到右和键盘、和人的两只手对上：左手（下面那行谱表）在左，右手在右
  for (const t of [...score.tracks].reverse()) {
    const cls = `t${Math.min(t.index, 2)}`;
    const wrap = h('div', `hand ${cls}`);
    const seg = h('div', 'seg');
    const auto = h('button', 'on', '电脑弹');
    const me = h('button', '', '我来弹');
    auto.title = '这只手由电脑弹出声音';
    me.title = '这只手不出声，我自己弹';
    auto.addEventListener('click', () => setMuted(t.index, false));
    me.addEventListener('click', () => setMuted(t.index, true));
    seg.append(auto, me);
    const label = h('button', 'toggle', '唱名');
    label.title = '在这只手的音符下面标出唱名';
    label.setAttribute('aria-label', t.name + '唱名');
    label.prepend(icon('eye'), icon('hidden'));
    label.addEventListener('click', () => void toggleLabels(t.index));
    wrap.append(h('span', 'dot'), h('span', 'hand-name', t.name), seg, label);
    handsEl.append(wrap);

    const sing = h('div', `sing-hand ${cls}`);
    const syllable = h('span', 'syl');
    sing.append(h('span', 'who', t.name), syllable);
    singEl.append(sing);

    handUi.set(t.index, { auto, me, label, sing, syllable });
  }
  singEl.insertBefore(btnKeys, singEl.querySelector('.sing-hand.t0'));
  singEl.append(waitStatus, singStatus);
  updateHands();
}

function updateHands(): void {
  for (const [track, ui] of handUi) {
    const muted = player.muted.has(track);
    ui.auto.classList.toggle('on', !muted);
    ui.me.classList.toggle('on', muted);
    const labels = !settings.labelsOff.includes(track);
    ui.label.classList.toggle('on', labels);
    ui.label.setAttribute('aria-pressed', String(labels));
    ui.auto.setAttribute('aria-pressed', String(!muted));
    ui.me.setAttribute('aria-pressed', String(muted));
    ui.sing.hidden = !labels;
  }
}

function setMuted(track: number, muted: boolean): void {
  if (muted) player.muted.add(track);
  else player.muted.delete(track);
  updateHands();
  resetWait();
}

async function toggleLabels(track: number): Promise<void> {
  const i = settings.labelsOff.indexOf(track);
  if (i >= 0) settings.labelsOff.splice(i, 1);
  else settings.labelsOff.push(track);
  saveSettings();
  updateHands();
  await withBusy('正在重新排版…', renderScore);
}

// ---------- 歌词窗口 ----------

function updateLyricsButton(): void {
  btnLyrics.hidden = !lyricRoom;
  btnLyrics.classList.toggle('on', !!lyricsOf(currentId));
}

function updateLyricsStatus(): void {
  const have = lyricTokens(lyricsText.value).length;
  lyricsStatus.textContent = !have ? '还没有歌词' : have < lyricRoom ? `现在有 ${have} 个字，后面 ${lyricRoom - have} 个音下面会空着` : `现在有 ${have} 个字，够用了`;
}

function showLyrics(): void {
  if (!currentId || !lyricRoom) return;
  lyricsText.value = lyricsOf(currentId) ?? '';
  $('lyrics-need').textContent = String(lyricRoom);
  // 曲名去掉括号里的版本说明再去搜；搜索词里带上常用的歌词站，它的结果会排在前面
  const song = (score?.title ?? '').replace(/[（(].*$/, '').trim();
  $<HTMLAnchorElement>('lyrics-search').href = `https://cn.bing.com/search?q=${encodeURIComponent(`${song} 歌词 lyrics.net.cn`)}`;
  updateLyricsStatus();
  if (!lyricsDialog.open) lyricsDialog.showModal();
}

async function saveLyricsText(): Promise<void> {
  if (!currentId) return;
  const words = lyricsText.value.trim();
  if (words) lyricsById[currentId] = words;
  else delete lyricsById[currentId];
  saveLyrics();
  lyricsDialog.close();
  updateLyricsButton();
  await withBusy('正在重新排版…', renderScore);
}

// ---------- 电钢琴、等待模式 ----------
// 等待模式：光标停在我要弹的音上，按对了才往下走；电脑那只手跟着我弹。
// “我的手”就是选成“我来弹”的那几只手。只在没有播放的时候起作用。

let waitOn = false;
let wait: WaitSession | undefined;
/** 一轮弹完之后的小结，显示到下一次按键为止 */
let waitSummary = '';
/** 琴上现在按着的键 -> 标成什么（held、ok、bad） */
const heldKeys = new Map<number, string>();
const midiLines: string[] = [];
let flashTimer: number | undefined;

/** 谱子、选段、哪只手归我变了之后，重新排一遍要弹的步子；错音统计从头算 */
function resetWait(): void {
  wait = waitOn && timeline ? new WaitSession(waitSteps(timeline, player.muted)) : undefined;
  waitSummary = '';
  refreshWait();
}

/** 光标被挪走的话重新对齐，然后把“等着按的键”和状态栏更新一遍 */
function refreshWait(): void {
  const marks = new Map(heldKeys);
  if (wait && waitOn && !player.playing) {
    if (Math.abs(player.beat - wait.from) > 1e-6) wait.seek(player.beat);
    for (const k of wait.missing) marks.set(k, marks.has(k) ? `${marks.get(k)} due` : 'due');
  }
  keyboard.setMarks(marks);

  let text = '';
  if (wait && waitOn) {
    const total = wait.steps.length;
    if (!total) text = '等我弹：这一段里没有要你弹的音';
    else if (player.playing) text = '等我弹：正在播放，暂停后继续等你';
    else text = waitSummary || `等我弹：第 ${Math.min(wait.index + 1, total)} / ${total} 步 · 错音 ${wait.wrong} 个`;
  }
  if (waitStatus.textContent !== text) waitStatus.textContent = text;
}

function toggleWait(): void {
  if (!score || !timeline) return;
  waitOn = !waitOn;
  // 没有接琴时允许直接在屏幕上试弹，退出等待后恢复原来的显示偏好。
  waitKeys = waitOn && !midiIn.devices.length ? true : undefined;
  if (waitOn) {
    if (selecting) toggleSelecting();
    player.pause();
    if (!player.muted.size) {
      // 两只手都交给电脑的话没有可等的：都改成我来弹
      for (const t of score.tracks) player.muted.add(t.index);
      updateHands();
      hint('两只手都由你来弹。只练一只手的话，把另一只手改回“电脑弹”，它会跟着你走', { duration: 6000 });
    }
  }
  resetWait();
  // 光标直接放到我要弹的第一个音上
  if (wait?.target) player.moveTo(wait.target.beat);
  updateToolbar();
}

function measureNames(list: { measure: number; count: number }[]): string {
  return list.map((w) => `第 ${measureNumber(w.measure)} 小节 ${w.count} 个`).join('，');
}

/** 一个键按下去了（琴上的，或者屏幕上点的） */
function noteOn(midi: number): void {
  let mark = 'held';
  if (wait && waitOn && !player.playing && timeline) {
    refreshWait();
    const result = wait.press(midi);
    if (result.kind !== 'idle') waitSummary = '';
    if (result.kind === 'hit') mark = 'ok';
    if (result.kind === 'wrong') {
      mark = 'bad';
      waitStatus.classList.add('flash');
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => waitStatus.classList.remove('flash'), 400);
    }
    if (result.done) {
      const next = wait.target;
      // 电脑那只手把这一步到下一步之间它的音弹出来
      player.accompany(result.done.beat, next ? next.beat : timeline.total);
      if (next) {
        player.moveTo(next.beat);
      } else {
        const worst = wait.worst(3);
        waitSummary = `弹完了：${wait.completed} 步，错音 ${wait.wrong} 个${worst.length ? `，最容易错的是${measureNames(worst)}` : ''}`;
        const again = player.loop;
        if (!again) hint(waitSummary, { duration: 9000 });
        // 回到开头接着等；不循环的话错音从头算，循环练的时候一直累计
        if (!again) wait.resetStats();
        wait.seek(0);
        player.moveTo(wait.target?.beat ?? 0);
        if (again) waitSummary = '';
      }
    }
  }
  heldKeys.set(midi, mark);
  refreshWait();
  if (midiDialog.open) updateMidiDialog();
}

function noteOff(midi: number): void {
  heldKeys.delete(midi);
  wait?.release(midi);
  refreshWait();
}

function onMidiMessage(data: Uint8Array): void {
  const fifths = score && timeline ? score.measures[timeline.locate(player.beat).measure].fifths : 0;
  midiLines.push(describeMidi(data, settings.labelMode === 'number' ? (key) => {
    const n = spell(key, fifths);
    return labelFor(n.step, n.alter, fifths, 'number', n.octave);
  } : undefined));
  if (midiLines.length > 60) midiLines.shift();
  const e = decodeMidi(data);
  if (e.kind === 'on') noteOn(e.midi);
  else if (e.kind === 'off') noteOff(e.midi);
  if (midiDialog.open) updateMidiDialog();
}

midiIn.onMessage = (data, _name, time, id) => {
  practice.receive(data, time, id);
  onMidiMessage(data);
};
midiIn.onDevices = () => {
  practice.devicesChanged();
  if (!midiIn.inputs.length) {
    for (const key of heldKeys.keys()) noteOff(key);
  }
  updateToolbar();
  if (midiDialog.open) updateMidiDialog();
};

async function connectMidi(quiet: boolean): Promise<void> {
  try {
    await midiIn.connect();
    if (!quiet) hint(midiIn.devices.length ? `已连接：${midiIn.devices.join('、')}` : '已经允许使用 MIDI 设备，但没找到琴：检查 USB 线和琴的电源');
  } catch (err) {
    if (!quiet) hint(`连接不上：${errorText(err)}`, { error: true });
  }
  updateToolbar();
  updateMidiDialog();
}

function updateMidiDialog(): void {
  const devices = midiIn.devices;
  midiStatus.classList.toggle('connected', midiIn.connected && devices.length > 0);
  midiStatus.textContent = !midiIn.supported
    ? '这个浏览器不支持接电钢琴。请用电脑上的 Chrome 或 Edge；iPad 上的浏览器都不行。'
    : !midiIn.connected
      ? '还没有连接。'
      : devices.length
        ? `已连接：${devices.join('、')}`
        : '浏览器已经允许使用 MIDI 设备，但没找到琴。检查 USB 线（要能传数据的线）和琴的电源，插好后这里会自动更新。';
  $('btn-midi-connect').hidden = !midiIn.supported || midiIn.connected;
  const worst = wait?.worst(8) ?? [];
  midiStats.textContent = !waitOn
    ? '打开“等我弹”之后，这里会记下每小节弹错了几个音。'
    : !wait?.wrong
      ? `这一轮还没有错音（已经弹对 ${wait?.completed ?? 0} 步）。`
      : `这一轮弹对 ${wait.completed} 步，错音 ${wait.wrong} 个：${measureNames(worst)}`;
  midiLog.textContent = midiLines.length ? midiLines.join('\n') : '还没有收到信号。连接后在琴上按一个键试试。';
  midiLog.scrollTop = midiLog.scrollHeight;
}

function showMidi(): void {
  updateMidiDialog();
  if (!midiDialog.open) midiDialog.showModal();
}

// ---------- 单独的节拍器 ----------

const solo = new Metronome({ now: () => piano.now, click: (when, accent) => piano.click(when, accent, true) });
solo.onBeat = (k) => {
  soloDots.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('now', i === k));
};

/** 这首曲子现在位置上的速度（算上变速）和拍号 */
function scoreBeat(): { bpm: number; beats: number } | undefined {
  if (!timeline || !score) return undefined;
  const beat = player.beat;
  const m = score.measures[timeline.locate(beat).measure];
  return { bpm: clampBpm((timeline.bpmAt(beat) * settings.tempo) / 100), beats: m?.beats ?? 4 };
}

function updateSolo(): void {
  soloBpmInput.value = soloRange.value = String(solo.bpm);
  soloBeats.value = String(solo.perBar);
  const count = solo.perBar || 1;
  if (soloDots.childElementCount !== count) soloDots.replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
  if (!solo.running) soloDots.querySelectorAll('i').forEach((dot) => dot.classList.remove('now'));
  btnSoloToggle.textContent = solo.running ? '停止' : '开始';
  btnSolo.classList.toggle('on', solo.running);
  btnSolo.setAttribute('aria-pressed', String(solo.running));
  const here = scoreBeat();
  soloTip.textContent = here ? `这首曲子现在是每分钟 ${here.bpm} 拍` : '';
}

function setSolo(bpm: number, beats = solo.perBar): void {
  solo.bpm = settings.soloBpm = clampBpm(bpm);
  solo.perBar = settings.soloBeats = beats;
  saveSettings();
  updateSolo();
}

async function toggleSolo(): Promise<void> {
  if (solo.running) {
    solo.stop();
  } else {
    if (player.playing) player.pause();
    await piano.resume();
    solo.begin();
  }
  updateSolo();
}

function showSolo(): void {
  updateSolo();
  if (!soloDialog.open) soloDialog.showModal();
}

const practice = new Practice({
  midi: midiIn,
  piano,
  hint,
  clearHint,
  beforeRecord: () => {
    if (!busyEl.hidden) throw new Error('请等谱子打开后再开始记录');
    if (selecting) throw new Error('请先选好练习段落，或按 Esc 退出选段');
    if (mapFocused) toggleFocus();
  },
  context: () => {
    const cursor = timeline?.locate(player.beat).measure ?? 0;
    const section = region && score?.measures[region.from].section;
    return {
      score: score && currentId && timeline && scoreSource ? {
        ...scoreSource, id: currentId, title: score.title,
        bars: region ? [region.from + 1, region.to + 1] : undefined,
        half: region?.half,
        section: section || undefined, cursorBar: cursor + 1, fifths: score.measures[cursor].fifths,
        bpm: timeline.bpmAt(player.beat),
      } : undefined,
      tempoPercent: settings.tempo,
      manualTracks: score?.tracks.filter((t) => player.muted.has(t.index)).map((t) => t.name) ?? [],
      wait: waitOn, loop: player.loop, metronome: player.metronome, soloBpm: solo.running ? solo.bpm : undefined,
    };
  },
  beforeReplay: () => {
    player.pause();
    solo.stop();
    updateSolo();
    piano.stopAll();
  },
});

// ---------- 工具栏 ----------

function showPianoKeys(): void {
  const visible = waitKeys ?? (mapOn ? settings.mapKeys ?? false : settings.sheetKeys ?? !touchDevice);
  keysEl.hidden = !visible;
  btnKeys.setAttribute('aria-expanded', String(visible));
  $('keys-label').textContent = visible ? '收起琴键' : '展开琴键';
}

function togglePianoKeys(): void {
  const show = Boolean(keysEl.hidden);
  if (waitKeys !== undefined) waitKeys = show;
  else {
    if (mapOn) settings.mapKeys = show;
    else settings.sheetKeys = show;
    saveSettings();
  }
  showPianoKeys();
}

function toggleFocus(): void {
  if (!mapOn || selecting) return;
  mapFocused = !mapFocused;
  updateMap();
}

const map = new BeatMapView((start, span, resize) => {
  if (!originalRegion || !score) return;
  const r = practiceRegion(originalRegion, start, span, score.measures, resize);
  if (span !== 'all' && typeof span === 'string' && !r.half) span = 1;
  setRegion(r, span);
}, (beat) => {
  player.seek(beat);
  if (!player.playing) void player.audition(beat);
});

function updateMap(): void {
  const visible = !!region && mapOn && !selecting;
  if (!visible || practice.active) mapFocused = false;
  if (!visible && scoreHost.inert) view.revealCursor();
  $('app').classList.toggle('in-map', visible);
  $('app').classList.toggle('map-focused', mapFocused);
  btnFocus.setAttribute('aria-pressed', String(mapFocused));
  btnFocus.title = mapFocused ? '显示顶部工具' : '收起顶部工具，留出练习空间';
  btnFocus.querySelector('span')!.textContent = mapFocused ? '退出专注' : '专注练习';
  showPianoKeys();
  $('beat-map').hidden = !visible;
  scoreHost.inert = visible;
  $('view-mode').hidden = !region || !!selecting;
  $('score-zoom').hidden = visible;
  function mark(id: string, active: boolean): void {
    const button = $(id);
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  }
  mark('btn-sheet', !visible);
  mark('btn-map', visible);
  mark('map-piano', !tapSound);
  mark('map-taps', tapSound);
  $('map-play').textContent = player.playing ? '暂停' : player.loop ? '循环播放' : '播放';
  const taps = visible && tapSound;
  if (player.taps !== taps) {
    player.taps = taps;
    if (player.playing) player.seek(player.beat);
    else piano.stopAll();
  }
  dirty = true;
}

function updateToolbar(): void {
  btnMetro.classList.toggle('on', player.metronome);
  btnCountIn.classList.toggle('on', player.countIn);
  btnLoop.classList.toggle('on', player.loop);
  btnSelect.classList.toggle('on', !!selecting);
  btnWait.classList.toggle('on', waitOn);
  const connected = midiIn.connected && midiIn.devices.length > 0;
  btnMidi.classList.toggle('on', connected);
  $('midi-label').textContent = connected ? '已连接' : '电钢琴';
  btnMidi.title = connected ? midiIn.devices.join('、') : '连接电钢琴与查看错音统计';
  btnMidi.setAttribute('aria-label', connected ? '电钢琴已连接 · ' + btnMidi.title : '连接电钢琴');
  regionChip.hidden = !region;
  if (region) {
    const bars = region.from === region.to ? measureNumber(region.from) : `${measureNumber(region.from)}–${measureNumber(region.to)}`;
    const half = region.half === 'first' ? ' · 前半' : region.half === 'second' ? ' · 后半' : '';
    regionText.textContent = `第 ${bars} 小节` + half;
  }
  updateMap();
  for (const button of [btnSelect, btnLoop, btnWait, btnMetro, btnCountIn]) {
    button.setAttribute('aria-pressed', String(button.classList.contains('on')));
  }
}

function setTempo(percent: number): void {
  const p = Math.min(120, Math.max(30, Math.round(percent / 5) * 5));
  settings.tempo = p;
  tempoInput.value = String(p);
  tempoInput.style.setProperty('--value', ((p - 30) / 90) * 100 + '%');
  $('tempo-percent').textContent = p + '%';
  $('map-half-speed').classList.toggle('on', p === 50);
  $('map-full-speed').classList.toggle('on', p === 100);
  player.tempoFactor = p / 100;
  saveSettings();
  dirty = true;
}

function setRegion(r: Region | undefined, span?: Span): void {
  if (!score) return;
  if (practice.active) {
    if (region) ($('map-start') as HTMLSelectElement).value = String(region.from);
    return hint('请先结束并保存这次练习，再更改选段');
  }
  const keep = r ? r.from : timeline?.locate(player.beat).measure;
  const resume = !!span && player.playing;
  if (!span) {
    originalRegion = r;
    player.loop = !!r;
  }
  region = r;
  mapOn = !!r;
  rebuildTimeline(keep);
  if (r && wait?.target) player.moveTo(wait.target.beat);
  view.setLoop(r?.from, r?.to);
  if (r && originalRegion && timeline) {
    const { from, to } = originalRegion;
    const label = from === to ? measureNumber(from) : measureNumber(from) + '–' + measureNumber(to);
    map.render(timeline, label, span ?? 'all');
  }
  updateToolbar();
  if (resume) void player.play();
}

function toggleSelecting(): void {
  if (!score) return;
  if (practice.active && !selecting) return hint('请先结束并保存这次练习，再更改选段');
  if (selecting) {
    selecting = undefined;
    view.setLoop(region?.from, region?.to);
    clearHint();
  } else {
    player.pause();
    selecting = {};
    hint('在谱子上点一下要练的第一个小节', { sticky: true });
  }
  updateToolbar();
}

function step(dir: 1 | -1): void {
  if (!timeline) return;
  if (player.playing) player.pause();
  const cur = player.beat;
  const target = dir > 0 ? timeline.nextStep(cur) : timeline.prevStep(cur);
  if (target === undefined) return;
  player.seek(target);
  void player.audition(target);
}

function setZoom(z: number): void {
  const zoom = Math.min(1.8, Math.max(0.5, Math.round(z * 10) / 10));
  if (zoom === settings.zoom) return;
  settings.zoom = zoom;
  saveSettings();
  view.zoom = zoom;
  $('zoom-level').textContent = Math.round(zoom * 100) + '%';
  void withBusy('正在重新排版…', () => {
    view.render();
    view.setLoop(region?.from, region?.to);
    dirty = true;
  });
}

view.onTap = (measure, offset) => {
  if (!score || !timeline) return;
  if (selecting) {
    if (selecting.from === undefined) {
      selecting.from = measure;
      view.setLoop(measure, measure, true);
      hint('再点一下最后一个小节（只练一小节就再点它一次）', { sticky: true });
    } else {
      const from = Math.min(selecting.from, measure);
      const to = Math.max(selecting.from, measure);
      selecting = undefined;
      clearHint();
      setRegion({ from, to });
    }
    return;
  }
  const start = timeline.beatOfMeasure(measure);
  if (start === undefined) {
    hint('这一小节不在选中的段落里');
    return;
  }
  if (region?.half && (offset < timeline.startOffset || offset >= timeline.startOffset + timeline.total)) {
    hint('当前只练半小节，回到合拍图选“1 小节”可练整小节');
    return;
  }
  const beat = start + Math.min(offset, score.measures[measure].duration) - timeline.startOffset;
  player.seek(beat);
  if (!player.playing) void player.audition(beat);
};

// ---------- 曲库 ----------

async function refreshLibrary(): Promise<LibraryItem[]> {
  const items = await listScores();
  libraryList.replaceChildren();
  for (const item of items) {
    const li = h('li');
    const open = h('button', 'library-open');
    open.classList.toggle('current', item.id === currentId);
    const cover = h('span', 'score-cover');
    cover.dataset.score = item.id;
    cover.setAttribute('aria-hidden', 'true');
    cover.append(icon('note'));
    const desc = h('span', 'score-description');
    desc.append(h('strong', '', item.title), h('small', '', [item.composer, item.note].filter(Boolean).join(' · ')));
    open.append(cover, desc);
    open.addEventListener('click', () => {
      libraryDialog.close();
      void openScore(item.id, item.title, item.composer);
    });
    li.append(open);
    if (!item.builtin) {
      const remove = h('button', 'library-remove', '删除');
      remove.addEventListener('click', async () => {
        if (!window.confirm(`从曲库里删除《${item.title}》？`)) return;
        await removeImported(item.id);
        await refreshLibrary();
      });
      li.append(remove);
    }
    libraryList.append(li);
  }
  if (!items.length) libraryList.append(h('li', 'library-empty', '曲库还是空的，先导入一份谱子'));
  return items;
}

async function showLibrary(): Promise<void> {
  if (practice.active) return hint('请先结束并保存这次练习，再换谱子');
  await refreshLibrary();
  if (!libraryDialog.open) libraryDialog.showModal();
}

// ---------- 每一帧刷新 ----------

let lastBeat = -1;
let lastPlaying = false;
let lastCount = -1;
let lastTempoText = '';
let lastInfo = '';

function frame(): void {
  requestAnimationFrame(frame);
  if (!score || !timeline || !view.isLoaded) return;
  const beat = player.beat;
  const playing = player.playing;
  const count = player.countInBeat;
  if (!dirty && beat === lastBeat && playing === lastPlaying && count === lastCount) return;
  dirty = false;
  lastBeat = beat;
  lastCount = count;

  const loc = timeline.locate(beat);
  const m = score.measures[loc.measure];
  const fraction = timeline.total ? beat / timeline.total : 0;
  progress.style.transform = `scaleX(${fraction})`;
  const inMap = mapOn && !selecting;
  if (inMap) map.place(beat);
  else view.place(loc.measure, loc.offset, m.duration, playing && count === 0);

  const keys: ActiveKey[] = [];
  const sung = new Map<number, { midi: number; label: string }[]>();
  for (const tn of timeline.activeAt(beat)) {
    const n = tn.note;
    const label = labelFor(n.step, n.alter, score.measures[n.measure].fifths, inMap ? 'number' : settings.labelMode, n.octave);
    let list = sung.get(n.track);
    if (!list) sung.set(n.track, (list = []));
    list.push({ midi: n.midi, label });
    // 播放时让键在音符结束前一点松开，同一个键连弹两次才看得出来
    if (playing && tn.end - beat <= Math.min(0.08, (tn.end - tn.start) * 0.2)) continue;
    keys.push({ midi: n.midi, track: n.track, label });
  }
  keyboard.setActive(keys);
  for (const [track, ui] of handUi) {
    const list = sung.get(track) ?? [];
    list.sort((a, b) => a.midi - b.midi);
    showLabels(ui.syllable, list.length ? list.map((x) => x.label) : ['·']);
  }

  countEl.hidden = count === 0;
  if (count) countEl.textContent = String(count);

  if (playing !== lastPlaying) {
    lastPlaying = playing;
    $('map-play').classList.toggle('playing', playing);
    iconPlay.toggleAttribute('hidden', playing);
    iconPause.toggleAttribute('hidden', !playing);
    $('map-play').textContent = playing ? '暂停' : player.loop ? '循环播放' : '播放';
  }

  const bpm = Math.round((timeline.bpmAt(beat) * settings.tempo) / 100);
  const tempoText = `${bpm} 拍/分`;
  if (tempoText !== lastTempoText) $('tempo-bpm').textContent = lastTempoText = tempoText;

  const where = m.implicit && loc.measure === 0 ? '弱起小节' : `第 ${m.number} / ${score.measures.length} 小节`;
  const info = [m.section, where, `${m.beats}/${m.beatType} 拍`].filter(Boolean).join('  ·  ');
  if (info !== lastInfo) {
    infoEl.textContent = lastInfo = info;
    infoEl.title = info + ' · ' + keyName(m.fifths, m.mode);
  }
}

// ---------- 事件 ----------

let wakeLock: WakeLockSentinel | undefined;

async function syncWakeLock(): Promise<void> {
  // 播放时不让平板自动熄屏；不支持的环境直接跳过
  try {
    if (player.playing && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = undefined));
    } else if (!player.playing && wakeLock) {
      await wakeLock.release();
      wakeLock = undefined;
    }
  } catch {
    wakeLock = undefined;
  }
}

player.onChange = () => {
  // 曲子一播放，单独的节拍器就让开
  if (player.playing && solo.running) {
    solo.stop();
    updateSolo();
  }
  dirty = true;
  void syncWakeLock();
  refreshWait();
};

function wire(): void {
  btnKeys.onclick = togglePianoKeys;
  btnFocus.onclick = toggleFocus;
  $('btn-library').addEventListener('click', () => void showLibrary());
  $('btn-empty-open').addEventListener('click', () => void showLibrary());
  $('btn-library-close').addEventListener('click', () => libraryDialog.close());
  $('btn-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void importFile(file);
  });

  $('btn-play').addEventListener('click', () => {
    if (selecting) toggleSelecting();
    player.toggle();
  });
  $('btn-start').addEventListener('click', () => player.seek(0));
  $('btn-prev').addEventListener('click', () => step(-1));
  $('btn-next').addEventListener('click', () => step(1));

  tempoInput.addEventListener('input', () => setTempo(Number(tempoInput.value)));
  $('btn-slower').addEventListener('click', () => setTempo(settings.tempo - 5));
  $('btn-faster').addEventListener('click', () => setTempo(settings.tempo + 5));

  btnMetro.addEventListener('click', () => {
    player.metronome = settings.metronome = !player.metronome;
    saveSettings();
    updateToolbar();
  });
  btnSolo.addEventListener('click', showSolo);
  $('btn-solo-close').addEventListener('click', () => soloDialog.close());
  btnSoloToggle.addEventListener('click', () => void toggleSolo());
  $('btn-solo-slower').addEventListener('click', () => setSolo(solo.bpm - 1));
  $('btn-solo-faster').addEventListener('click', () => setSolo(solo.bpm + 1));
  soloRange.addEventListener('input', () => setSolo(Number(soloRange.value)));
  soloBpmInput.addEventListener('change', () => setSolo(Number(soloBpmInput.value)));
  soloBeats.addEventListener('change', () => setSolo(solo.bpm, Number(soloBeats.value)));
  $('btn-solo-match').addEventListener('click', () => {
    const here = scoreBeat();
    if (here) setSolo(here.bpm, [2, 3, 4, 6].includes(here.beats) ? here.beats : 0);
  });
  btnCountIn.addEventListener('click', () => {
    player.countIn = settings.countIn = !player.countIn;
    saveSettings();
    updateToolbar();
  });
  btnSelect.addEventListener('click', toggleSelecting);
  $('btn-sheet').onclick = () => { mapOn = false; updateMap(); };
  $('btn-map').onclick = () => { mapOn = true; updateMap(); };
  $('map-piano').onclick = () => { tapSound = false; updateMap(); };
  $('map-taps').onclick = () => { tapSound = true; updateMap(); };
  $('map-half-speed').onclick = () => setTempo(50);
  $('map-full-speed').onclick = () => setTempo(100);
  $('map-play').onclick = () => player.toggle();
  $('btn-region-clear').addEventListener('click', () => setRegion(undefined));
  btnLoop.addEventListener('click', () => {
    player.loop = !player.loop;
    updateToolbar();
  });

  for (const mode of LABEL_MODES) {
    const opt = h('option', '', mode.name);
    opt.value = mode.id;
    labelModeSelect.append(opt);
  }
  labelModeSelect.value = settings.labelMode;
  labelModeSelect.addEventListener('change', () => {
    settings.labelMode = labelModeSelect.value as LabelMode;
    saveSettings();
    labelModeSelect.blur();
    void withBusy('正在重新排版…', renderScore);
  });

  btnWait.addEventListener('click', toggleWait);
  btnMidi.addEventListener('click', showMidi);
  $('btn-midi-close').addEventListener('click', () => midiDialog.close());
  $('btn-midi-connect').addEventListener('click', () => void connectMidi(false));
  $('btn-midi-reset').addEventListener('click', () => {
    wait?.resetStats();
    waitSummary = '';
    refreshWait();
    updateMidiDialog();
  });

  btnLyrics.addEventListener('click', showLyrics);
  $('btn-lyrics-close').addEventListener('click', () => lyricsDialog.close());
  $('btn-lyrics-save').addEventListener('click', () => void saveLyricsText());
  $('btn-lyrics-clear').addEventListener('click', () => {
    lyricsText.value = '';
    updateLyricsStatus();
    lyricsText.focus();
  });
  lyricsText.addEventListener('input', updateLyricsStatus);

  $('btn-zoom-out').addEventListener('click', () => setZoom(settings.zoom - 0.1));
  $('btn-zoom-in').addEventListener('click', () => setZoom(settings.zoom + 0.1));

  // 点过的按钮不保留焦点，这样空格键始终是播放 / 暂停
  document.addEventListener('click', (e) => {
    (e.target as HTMLElement).closest('button')?.blur();
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'SELECT' || target.tagName === 'INPUT') {
      const recordShortcut = e.code === 'KeyR' && target.matches('input[type="range"]');
      if (e.code !== 'Space' && !recordShortcut) return;
    }
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (selecting) toggleSelecting();
        player.toggle();
        break;
      case 'ArrowRight':
        e.preventDefault();
        step(1);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        step(-1);
        break;
      case 'Home':
        e.preventDefault();
        player.seek(0);
        break;
      case 'KeyM':
        btnMetro.click();
        break;
      case 'KeyT':
        void toggleSolo();
        break;
      case 'KeyL':
        btnLoop.click();
        break;
      case 'KeyW':
        btnWait.click();
        break;
      case 'KeyR':
        if (!e.repeat) $('btn-record').click();
        break;
      case 'Escape':
        if (selecting) toggleSelecting();
        else if (mapFocused) toggleFocus();
        break;
    }
  });

  let resizeTimer: number | undefined;
  // 琴键、专注模式或 iPad 分屏都会改变可用高度。重新检查光标，避免被工具条遮挡。
  new ResizeObserver(() => {
    if (mapOn && !selecting) map.revealCurrent();
    else if (!selecting) view.revealCursor();
    dirty = true;
  }).observe(scoreHost.parentElement!);
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (view.renderIfResized()) {
        view.setLoop(region?.from, region?.to);
        dirty = true;
      }
    }, 250);
  });

  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    dragDepth++;
    document.body.classList.add('dragging');
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove('dragging');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragging');
    const file = e.dataTransfer?.files[0];
    if (file) void importFile(file);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncWakeLock();
  });
}

async function init(): Promise<void> {
  $('app').classList.toggle('touch-device', touchDevice);
  if (touchDevice && !midiIn.supported) {
    btnMidi.hidden = true;
    $('btn-record').hidden = true;
  }
  mountIcons();
  player.metronome = settings.metronome;
  solo.bpm = clampBpm(settings.soloBpm);
  solo.perBar = settings.soloBeats;
  updateSolo();
  player.countIn = settings.countIn;
  view.zoom = settings.zoom;
  $('zoom-level').textContent = Math.round(view.zoom * 100) + '%';
  wire();
  setTempo(settings.tempo);
  updateToolbar();

  singStatus.textContent = '钢琴音色加载中…';
  void piano
    .load(`${import.meta.env.BASE_URL}samples/piano/`, (done, total) => {
      singStatus.textContent = done < total ? `钢琴音色加载中 ${done}/${total}` : '';
    })
    .then(() => {
      singStatus.textContent = !piano.ctx ? '当前浏览器无音频，仅显示节拍' : piano.loaded ? '' : '钢琴音色没加载成功，暂时用合成音';
    });

  // 以前允许过用 MIDI 设备的话，直接连上，不用每次点
  void midiIn.allowedBefore().then((yes) => {
    if (yes) void connectMidi(true);
  });

  const items = await refreshLibrary();
  // 练习链接只从自带曲库选谱，没指定曲子时仍打开上次练习的那首。
  const params = new URLSearchParams(location.search);
  const linked = items.find((i) => i.builtin && i.id === `builtin:${params.get('score')}`);
  const start = linked ?? items.find((i) => i.id === settings.lastScore) ?? items[0];
  if (start) {
    await openScore(start.id, start.title, start.composer);
    const range = /^(\d+)-(\d+)$/.exec(params.get('bars') ?? '');
    if (linked && score && range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (1 <= from && from <= to && to <= score.measures.length) setRegion({ from: from - 1, to: to - 1 });
    }
  } else emptyEl.hidden = false;
  requestAnimationFrame(frame);
}

// 调试和自动化测试用
Object.assign(window, {
  __schwingt: {
    player,
    piano,
    view,
    settings,
    get score() {
      return score;
    },
    get timeline() {
      return timeline;
    },
    get region() {
      return region;
    },
    get orderMismatch() {
      return orderMismatch;
    },
    get wait() {
      return wait;
    },
    solo,
    /** 假装琴发来一条 MIDI 消息 */
    midi: (bytes: number[]) => onMidiMessage(new Uint8Array(bytes)),
  },
});

void init();
