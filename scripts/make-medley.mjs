// 串烧：《夜间巡航》（Night Cruising，牛尾宪辅）×《诀别书》（邓垚）×《爱乐之城》（Mia & Sebastian's Theme，Justin Hurwitz），
// 直接写成 MusicXML。用法：node scripts/make-medley.mjs
//
// 怎么编的：
// - 调：三首都移到白键上。夜间巡航原来是 e 小调，移到 a 小调（和声 F – G – Am – Am）；
//   诀别书原来是 F 大调记谱，移到 C 大调记谱（和声 F – G – Em – Am）；爱乐之城原来是 A 大调，移到 C 大调。
//   a 小调和 C 大调用同一组白键，接起来不用转调
// - 顺序：爱乐之城的主题先轻轻地弹一遍当引子（3/4）→ 夜间巡航（4/4）一层层推到最响 →
//   一下子静下来，诀别书（4/4，慢）先单音、再配上和弦，最后收在 C 上 →
//   爱乐之城完整地再来一遍，后面接它的第二句 → 尾声回到夜间巡航的那个重复音，越来越慢
// - 左手不跳：爱乐之城每小节三个音一拍一个，低音只在 do、re 两个键上换；
//   夜间巡航和诀别书用 F、G、A 三个挨着的手位，根音、五度、八度分开弹，和《反方向的钟》里是同一套
//   （诀别书的 Em 低音放在 sol 上，手不用往下够）
// - 右手的和弦都在六度以内。爱乐之城的长音先单独弹出来，另外两个音在第二拍补进去（记成连线）
//
// 旋律对照 OnlineSequencer 上的公开序列 3919740（夜间巡航）、400967（爱乐之城），
// 和人人钢琴网上的《诀别书》简谱（Music-16458，只取了主题和结尾的收束）。
// 小节的记法见 scripts/lib/score.mjs。
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain, up, writeScore } from './lib/score.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/scores/medley.musicxml');

// ---------- 爱乐之城（3/4，一小节 12）----------
/** 左手：一拍一个音，最低的那个是低音 */
const W = {
  C: { lh: 'C3:4 G3:4 B3:4', chords: 'Cmaj7@0' },
  Dm: { lh: 'D3:4 A3:4 C4:4', chords: 'Dm7@0' },
  G: { lh: 'D3:4 G3:4 B3:4', chords: 'G/D@0' },
  F: { lh: 'C3:4 F3:4 A3:4', chords: 'F/C@0' },
};
const P = 'change@0';
/** 主题的三种开头：mi la ti do ti la｜fa la ti do ti la｜re do ti do ti la */
const RISE = 'E5:2/1 A5:2/2 B5:2/3 C6:2/4 B5:2/3 A5:2/2';
const RISE_FA = 'F5:2/1 A5:2/2 B5:2/3 C6:2/4 B5:2/3 A5:2/2';
const FALL = 'D6:2/5 C6:2/4 B5:2/3 C6:2/4 B5:2/3 A5:2/2';

/** 引子：单音旋律，很轻。最后一小节渐慢，停一下 */
const theme = [
  { time: '3/4', label: '爱乐之城', cue: '轻轻地', dyn: 'p', tempo: '96@0', rh: RISE, ...W.C, lh: 'C3:4/5 G3:4/2 B3:4/1', pedal: 'start@0' },
  { rh: 'F5:12/1', ...W.Dm, lh: 'D3:4/5 A3:4/2 C4:4/1' },
  { rh: RISE_FA, ...W.G, lh: 'D3:4/5 G3:4/2 B3:4/1' },
  { rh: 'E5:12/1', ...W.C },
  { rh: plain(RISE), ...W.C },
  { rh: 'F5:12', ...W.Dm },
  { rh: FALL, ...W.G },
  { cue: '渐慢', tempo: '84@0 70@8', rh: 'E5:8~ E5:4^', lh: 'C3:4 G3:4 C4:4^', chords: 'C@0', pedal: 'change@0 stop@12' },
].map((bar) => ({ level: 0.6, pedal: P, ...bar }));

/** 再现：长音下面补上和弦，力度大一些；最后两拍 sol la ti do 爬上去，接第二句 */
const themeFull = [
  { time: '3/4', label: '爱乐之城', cue: '静下来，再慢慢唱开', dyn: 'mp', tempo: '100@0', level: 0.8, rh: plain(RISE), ...W.C, pedal: 'start@0' },
  { level: 0.8, rh: 'F5:4~/5 F5+D5+A4:8', ...W.Dm },
  { level: 0.84, rh: plain(RISE_FA), ...W.G },
  { level: 0.84, rh: 'E5:4~/5 E5+C5+G4:8', ...W.C },
  { level: 0.9, rh: plain(RISE), ...W.C },
  { level: 0.9, rh: 'F5:4~ F5+D5+A4:8', ...W.Dm },
  { level: 0.96, rh: plain(FALL), ...W.G },
  { wedge: 'crescendo', level: [0.96, 1.12], rh: 'E5:4/1 G5:2/1 A5:2/2 B5:2/3 C6:2/4', ...W.C },
  // 第二句：fa mi re mi re do｜la – ti｜mi re do re do ti｜la
  { cue: '第二句', wedge: 'stop', dyn: 'f', level: 1.15, rh: 'F6:2/5 E6:2/4 D6:2/3 E6:2/4 D6:2/3 C6:2/2', ...W.Dm },
  { level: 1.15, rh: 'A5:8/1 B5:4/2', ...W.G },
  { level: 1.15, rh: 'E6:2/5 D6:2/4 C6:2/3 D6:2/4 C6:2/3 B5:2/2', ...W.C },
  { level: 1.1, rh: 'A5:4~/5 A5+F5+C5:8', ...W.F, lh: 'C3:4/5 F3:4/2 A3:4/1' },
  { level: 1.15, rh: 'F6:2 E6:2 D6:2 E6:2 D6:2 C6:2', ...W.Dm },
  { level: 1.15, rh: 'A5:8 B5:4', ...W.G },
  { wedge: 'diminuendo', level: [1.1, 0.9], rh: 'E6:2 D6:2 C6:2 D6:2 C6:2 B5:2', ...W.G },
  { cue: '渐慢', wedge: 'stop', tempo: '88@0 76@8', level: 0.8, rh: 'C6:4~/5 C6+G5+E5:4~ C6+G5+E5:4^', lh: 'C3:4 G3:4 C4:4^', chords: 'C@0', pedal: 'change@0 stop@12' },
].map((bar) => ({ pedal: P, ...bar }));

// ---------- 夜间巡航（4/4，一小节 16）----------
/** 一拍一个音：根音、五度、八度、五度 */
const WALK = { F: 'F2:4 C3:4 F3:4 C3:4', G: 'G2:4 D3:4 G3:4 D3:4', A: 'A2:4 E3:4 A3:4 E3:4' };
/** 同样的音，半拍一个，一小节弹两遍 */
const ROLL = {
  F: 'F2:2 C3:2 F3:2 C3:2 F2:2 C3:2 F3:2 C3:2',
  G: 'G2:2 D3:2 G3:2 D3:2 G2:2 D3:2 G3:2 D3:2',
  A: 'A2:2 E3:2 A3:2 E3:2 A2:2 E3:2 A3:2 E3:2',
};
const HALVES = 'change@0 change@8';
const walk = (c) => ({ lh: WALK[c], chords: `${c === 'A' ? 'Am' : c}@0`, pedal: HALVES });
const roll = (c) => ({ lh: ROLL[c], chords: `${c === 'A' ? 'Am' : c}@0`, pedal: HALVES });

/** 第一主题：同一个音（la）一直敲，只在第四拍让到 sol 再回来；最后一个 la 提前半拍进来，拖过小节线 */
const PULSE = 'A4:2 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2 A4:2~';
const PULSE_UP = 'A4:2 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2 B4:2~';
const PULSE_END = 'B4:2 B4:2 B4:2 B4:2 A4:2 B4:2 A4:2 G4:2';
/** 第二主题：mi re mi re – do la，la 拖过小节线 */
const CALL = 'E5:1/4 D5:1/3 E5:1/4 D5:1~/3 D5:4 C5:2/2 A4:2~/1';
const CALL_END = 'E5:2 D5:2 E5:2 D5:2 D5:2 E5:2 A4:2 B4:2';

const cruise = [
  // 第一遍：单音，左手一拍一个音
  { time: '4/4', label: '夜间巡航', cue: '稳稳地往前开', dyn: 'mp', tempo: '112@0', level: 0.78, rh: 'A4:2/3 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2/2 A4:2~/3', ...walk('F'), lh: 'F2:4/5 C3:4/2 F3:4/1 C3:4/2', pedal: 'start@0 change@8' },
  { level: 0.78, rh: PULSE, ...walk('G') },
  { level: 0.8, rh: 'A4:2 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2/2 B4:2~/4', ...walk('A') },
  { level: 0.82, rh: PULSE_END, ...walk('A') },
  // 第二遍加一层：第一、三拍垫上和弦，左手变成半拍一个音
  { cue: '加一层', dyn: 'mf', level: 0.95, rh: 'A4+F4+C4:2/5 A4:2 A4:2 A4:2 A4+F4+C4:2 A4:2 G4:2 A4:2~', ...roll('F') },
  { level: 0.95, rh: 'A4+D4:2 A4:2 A4:2 A4:2 A4+D4:2 A4:2 G4:2 A4:2~', ...roll('G') },
  { level: 0.98, rh: 'A4+E4+C4:2 A4:2 A4:2 A4:2 A4+E4+C4:2 A4:2 G4:2 B4:2~', ...roll('A') },
  { level: 1.0, rh: 'B4+E4:2 B4:2 B4:2 B4:2 A4+E4:2 B4:2 A4:2 G4:2', ...roll('A') },
  // 第二主题
  { cue: '第二主题', dyn: 'f', level: 1.12, rh: `r:4 ${CALL}`, ...roll('F') },
  { level: 1.12, rh: `A4:4 ${plain(CALL)}`, ...roll('G') },
  { level: 1.14, rh: 'A4:4 E5:1 D5:1 E5:1 D5:1~ D5:4 C5:2 G5:2/5', ...roll('A') },
  { level: 1.16, rh: 'E5:2/4 D5:2 E5:2 D5:2 D5:2 E5:2 A4:2/1 B4:2/2', ...roll('A') },
  // 高八度再来一遍，左手第一下是八度
  { cue: '高八度', dyn: 'ff', level: 1.26, rh: `r:4 ${up(plain(CALL))}`, ...roll('F'), lh: `F3+F2:2 C3:2 F3:2 C3:2 F2:2 C3:2 F3:2 C3:2`, ottava: 'start@4' },
  { level: 1.26, rh: `A5:4 ${up(plain(CALL))}`, ...roll('G') },
  { level: 1.28, rh: 'A5:4 E6:1 D6:1 E6:1 D6:1~ D6:4 C6:2 G6:2', ...roll('A') },
  { level: 1.3, rh: up(CALL_END), ...roll('A'), ottava: 'stop@16' },
  // 最响的地方：第一主题回来，每拍都是和弦
  { cue: '最响', level: 1.34, rh: 'A5+F5+C5:2/5 A5:2 A5+F5+C5:2 A5:2 A5+F5+C5:2 A5:2 G5:2 A5:2~', ...roll('F'), lh: `F3+F2:2 C3:2 F3:2 C3:2 F2:2 C3:2 F3:2 C3:2` },
  { level: 1.34, rh: 'A5+D5:2 A5:2 A5+D5:2 A5:2 A5+D5:2 A5:2 G5:2 A5:2~', ...roll('G') },
  { level: 1.36, rh: 'A5+E5+C5:2 A5:2 A5+E5+C5:2 A5:2 A5+E5+C5:2 A5:2 G5:2 B5:2~', ...roll('A') },
  { level: 1.38, rh: 'B5+E5:2 B5:2 B5+E5:2 B5:2 A5+E5:2 B5:2 A5:2 G5:2', ...roll('A') },
  // 落在 la 上，慢慢收住
  { cue: '渐弱', wedge: 'diminuendo', level: [1.3, 0.8], tempo: '104@0 92@8', rh: 'A5+E5+C5:8~ A5+E5+C5:4 r:4', lh: 'A2:2 E3:2 A3:2 E3:2 A2:8', chords: 'Am@0', pedal: 'change@0 change@8 stop@16' },
];

// ---------- 诀别书（4/4，慢）----------
/** 主题：la 起，mi re 来回荡，中间够到高八度的 la；第二句整体低一个音，从 sol 起 */
const SIGH = 'A4:2/1 E5:1/4 D5:1/3 E5:2 D5:2 E5:2/2 A5:2/5 E5:2 D5:2';
const SIGH_LOW = 'G4:2/1 D5:1/4 C5:1/3 D5:2 C5:2 D5:2/2 G5:2/5 D5:2 C5:2';
/** Em 的低音放在 sol 上：sol、mi、sol、mi，手位和 G 一样 */
const EM_WALK = { lh: 'G2:4 E3:4 G3:4 E3:4', chords: 'Em/G@0', pedal: HALVES };
const EM_ROLL = { lh: 'G2:2 E3:2 G3:2 E3:2 G2:2 E3:2 G3:2 E3:2', chords: 'Em/G@0', pedal: HALVES };

const farewell = [
  // 第一遍：单音，左手一拍一个音
  { label: '诀别书', cue: '一下子静下来', dyn: 'p', tempo: '66@0', level: 0.62, rh: SIGH, ...walk('F'), pedal: 'start@0 change@8' },
  { level: 0.62, rh: 'E5:1/3 D5:1/2 E5:1 D5:1 E5:2 D5:2 G4:8/1', ...walk('G') },
  { level: 0.66, rh: SIGH_LOW, ...EM_WALK },
  { level: 0.66, rh: 'D5:1/2 E5:1/3 D5:1 E5:1 D5:2 B4:2/1 C5:8/2', ...walk('A') },
  // 第二遍加一层：第一、三拍垫上和弦，左手半拍一个音
  { cue: '加一层', dyn: 'mf', wedge: 'crescendo', level: [0.85, 0.95], rh: 'A4+F4+C4:2 E5:1 D5:1 E5:2 D5:2 E5+C5+A4:2 A5:2 E5:2 D5:2', ...roll('F') },
  { wedge: 'stop', level: 0.98, rh: 'E5:1 D5:1 E5:1 D5:1 E5:2 D5:2 G4+D4:8', ...roll('G') },
  { level: 1.0, rh: 'G4+E4:2 D5:1 C5:1 D5:2 C5:2 D5+B4+G4:2 G5:2 D5:2 C5:2', ...EM_ROLL },
  { level: 0.96, rh: 'D5:1 E5:1 D5:1 E5:1 D5:2 B4:2 C5+A4+E4:8', ...roll('A') },
  // 收束：re mi re mi re – ti，落在 do 上。停在 C 上，正好接爱乐之城
  { cue: '渐慢', wedge: 'diminuendo', level: [0.85, 0.7], tempo: '60@0 54@8', rh: 'D5:2/2 E5:2/3 D5:2 E5:2 D5:4 B4:4/1', lh: 'A2:4 E3:4 A2:4 E3:4', chords: 'Am@0', pedal: HALVES },
  { wedge: 'stop', dyn: 'p', level: 0.62, tempo: '50@0', rh: 'C5:8~/2 C5+G4+E4:8^', lh: 'C3:4 G3:4 C4:8^', chords: 'C@0', pedal: 'change@0 stop@16' },
];

// ---------- 尾声：夜间巡航的重复音，越来越慢，最后停在 la mi do 上 ----------
const coda = [
  { time: '4/4', label: '尾声', cue: '远去', dyn: 'p', tempo: '92@0', level: 0.62, rh: 'A5:2/3 A5:2 A5:2 A5:2 A5:2 A5:2 G5:2/2 A5:2~/3', ...walk('F'), pedal: 'start@0 change@8' },
  { cue: '渐慢', level: [0.6, 0.5], tempo: '84@0 74@8', rh: 'A5:2 A5:2 A5:2 A5:2 A5:4 G5:4', ...walk('G') },
  { dyn: 'pp', level: 0.45, tempo: '64@0 54@8', rh: 'A5+E5+C5:8~ A5+E5+C5:8^', lh: 'A2:4 E3:4 A3:8^', chords: 'Am@0', pedal: 'change@0 stop@16' },
];

writeScore(OUT, {
  title: '夜间巡航 × 诀别书 × 爱乐之城（串烧）',
  composer: '牛尾宪辅 / 邓垚 / Justin Hurwitz',
  software: 'schwingt make-medley',
  tempo: 96,
  bars: [...theme, ...cruise, ...farewell, ...themeFull, ...coda],
});
