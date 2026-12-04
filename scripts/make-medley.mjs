// 串烧：《夜间巡航》（Night Cruising，牛尾宪辅）→《爱乐之城》（Another Day of Sun，Justin Hurwitz）→《诀别书》（邓垚），
// 直接写成 MusicXML。用法：node scripts/make-medley.mjs
//
// 照抖音上常见的弹法编：一口气连着弹，全曲 4/4、一个速度，中间不停。
// - 为什么能连起来：三首的和声本来就是一家。移到白键上以后，
//   夜间巡航是 F – G – Am – Am，爱乐之城是 F – G – Am – Em，诀别书是 F – G – Em – Am，
//   左手一直在同一圈里转，右手换一句旋律就到了下一首
// - 顺序：夜间巡航开头（单音 → 加和弦 → 第二主题）→ 爱乐之城的那句钢琴前奏（先原位，再高八度）→
//   诀别书（主题 → 加花的“高燃”段，全曲最响）→ 把最后一句再说一遍，收在 la 上
// - 诀别书的时值写成原谱的两倍（原谱每分钟 60 拍、十六分音符为主，这里每分钟 120 拍、八分音符为主），
//   实际听起来一样快，谱面上和前两首对得齐
// - 左手不跳：F、G、A 三个挨着的手位，根音、五度、八度分开弹，和《反方向的钟》里是同一套；
//   Em 的低音放在 sol 上，手位和 G 一样
// - 右手的和弦都在六度以内；诀别书加花那段是拇指守着一个音、上面的音来回够，手张开到八度不用挪
//
// 旋律对照 OnlineSequencer 上的公开序列 3919740（夜间巡航）、469248（Another Day of Sun），
// 和人人钢琴网上的《诀别书》简谱（Music-16458）。
// 小节的记法见 scripts/lib/score.mjs。
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain, up, writeScore } from './lib/score.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/scores/medley.musicxml');

// ---------- 左手 ----------
/** 一拍一个音：根音、五度、八度、五度。Em 的低音放在 sol 上 */
const WALK = { F: 'F2:4 C3:4 F3:4 C3:4', G: 'G2:4 D3:4 G3:4 D3:4', Am: 'A2:4 E3:4 A3:4 E3:4', Em: 'G2:4 E3:4 G3:4 E3:4' };
/** 同样的音，半拍一个，一小节弹两遍 */
const ROLL = Object.fromEntries(Object.entries(WALK).map(([c, s]) => [c, `${s} ${s}`.replace(/:4/g, ':2')]));
const HALVES = 'change@0 change@8';
const name = (c) => (c === 'Em' ? 'Em/G' : c);
const walk = (c) => ({ lh: WALK[c], chords: `${name(c)}@0`, pedal: HALVES });
const roll = (c) => ({ lh: ROLL[c], chords: `${name(c)}@0`, pedal: HALVES });
/** 段落的第一下：F 上的八度，后面照常 */
const ARRIVE = 'F3+F2:2 C3:2 F3:2 C3:2 F2:2 C3:2 F3:2 C3:2';

// ---------- 夜间巡航 ----------
/** 第一主题：同一个音（la）一直敲，只在第四拍让到 sol 再回来；最后一个 la 提前半拍进来，拖过小节线 */
const PULSE = 'A4:2 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2 A4:2~';
/** 第二主题：mi re mi re – do la，la 拖过小节线 */
const CALL = 'E5:1/4 D5:1/3 E5:1/4 D5:1~/3 D5:4 C5:2/2 A4:2~/1';

const cruise = [
  // 第一遍：单音，左手一拍一个音
  { label: '夜间巡航', cue: '稳稳地往前开', dyn: 'mp', level: 0.78, rh: 'A4:2/3 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2/2 A4:2~/3', ...walk('F'), lh: 'F2:4/5 C3:4/2 F3:4/1 C3:4/2', pedal: 'start@0 change@8' },
  { level: 0.78, rh: PULSE, ...walk('G') },
  { level: 0.8, rh: 'A4:2 A4:2 A4:2 A4:2 A4:2 A4:2 G4:2/2 B4:2~/4', ...walk('Am') },
  { level: 0.82, rh: 'B4:2 B4:2 B4:2 B4:2 A4:2 B4:2 A4:2 G4:2', ...walk('Am') },
  // 第二遍加一层：第一、三拍垫上和弦，左手变成半拍一个音
  { cue: '加一层', dyn: 'mf', level: 0.95, rh: 'A4+F4+C4:2/5 A4:2 A4:2 A4:2 A4+F4+C4:2 A4:2 G4:2 A4:2~', ...roll('F') },
  { level: 0.95, rh: 'A4+D4:2 A4:2 A4:2 A4:2 A4+D4:2 A4:2 G4:2 A4:2~', ...roll('G') },
  { level: 0.98, rh: 'A4+E4+C4:2 A4:2 A4:2 A4:2 A4+E4+C4:2 A4:2 G4:2 B4:2~', ...roll('Am') },
  { level: 1.0, rh: 'B4+E4:2 B4:2 B4:2 B4:2 A4+E4:2 B4:2 A4:2 G4:2', ...roll('Am') },
  // 第二主题
  { cue: '第二主题', dyn: 'f', level: 1.1, rh: `r:4 ${CALL}`, ...roll('F') },
  { level: 1.1, rh: `A4:4 ${plain(CALL)}`, ...roll('G') },
  { level: 1.12, rh: 'A4:4 E5:1 D5:1 E5:1 D5:1~ D5:4 C5:2 G5:2/5', ...roll('Am') },
  // 这一串八分音符直接滑进爱乐之城
  { wedge: 'crescendo', level: [1.12, 1.2], rh: 'E5:2/4 D5:2 E5:2 D5:2 D5:2 E5:2 A4:2/1 B4:2/2', ...roll('Am') },
];

// ---------- 爱乐之城（Another Day of Sun 的钢琴前奏）----------
/** 四小节一句，每小节是一个分解和弦：fa la do｜sol ti re｜mi do la（往下）｜ti sol mi（往下） */
const SUN = [
  'F4:2/1 A4:2/2 C5:2/4 C5:1 F4:2/1 F4:1 A4:2/2 C5:2/4 C5:2',
  'G4:2/1 B4:2/2 D5:2/4 D5:1 G4:2/1 B4:1/2 D5:2/3 G5:2/5 F5:2/4',
  'E5:2/5 C5:2/3 A4:2/1 A4:1 E5:2/5 E5:1 C5:2/3 A4:2/1 A4:2',
  'B4:2/5 G4:2/3 E4:2/1 E4:1 B4:2/5 B4:1 G4:2/3 E4:2/1 E4:2',
];
const SUN_CHORDS = ['F', 'G', 'Am', 'Em'];

const sun = [
  ...SUN.map((rh, k) => ({ level: 1.2, rh, ...roll(SUN_CHORDS[k]) })),
  // 高八度再来一遍
  ...SUN.map((rh, k) => ({ level: 1.28, rh: up(plain(rh)), ...roll(SUN_CHORDS[k]) })),
];
Object.assign(sun[0], { label: '爱乐之城', cue: '亮起来', wedge: 'stop', dyn: 'f', lh: ARRIVE });
Object.assign(sun[4], { cue: '高八度', dyn: 'ff', lh: ARRIVE, ottava: 'start@0' });
Object.assign(sun[7], { ottava: 'stop@16' });

// ---------- 诀别书 ----------
const farewell = [
  // 主题：la – mi re mi re｜mi 高音la mi re｜mi re mi re mi re｜sol。每两小节一个和弦，左手退回一拍一个音
  { label: '诀别书', cue: '收一点，唱出来', dyn: 'mf', level: 1.0, rh: 'A4+F4+C4:4/5 E5:2/4 D5:2/3 E5:4 D5:4', ...walk('F') },
  { level: 1.0, rh: 'E5:4/2 A5:4/5 E5:4 D5:4', ...walk('F') },
  { level: 1.02, rh: 'E5:2/3 D5:2/2 E5:2 D5:2 E5:4 D5:4', ...walk('G') },
  { level: 1.0, rh: 'G4+D4:16', ...walk('G') },
  // 第二句整体低一个音，从 sol 起
  { level: 1.04, rh: 'G4+E4:4/5 D5:2/4 C5:2/3 D5:4 C5:4', ...walk('Em') },
  { level: 1.04, rh: 'D5:4/2 G5:4/5 D5:4 C5:4', ...walk('Em') },
  { level: 1.06, rh: 'D5:2/2 E5:2/3 D5:2 E5:2 D5:4 B4:4/1', ...walk('Am') },
  { wedge: 'crescendo', level: [1.06, 1.25], rh: 'C5+A4+E4:16', ...walk('Am') },
  // 加花：拇指守着 la（后面是 sol），旋律在上面来回够。全曲最响
  { cue: '加花，最响', wedge: 'stop', dyn: 'ff', level: 1.32, rh: 'A4:2/1 F4:2/1 E5:2/4 D5:2/3 E5:2/4 A4:2/1 D5:2/3 A4:2/1', ...roll('F'), lh: ARRIVE },
  { level: 1.34, rh: 'E5:2/3 A4:2/1 A5:2/5 A4:2/1 E5:2/3 A4:2/1 D5:2/2 A4:2/1', ...roll('F') },
  { level: 1.34, rh: 'E5:2 D5:2 E5:2 D5:2 E5:4 D5:4', ...roll('G') },
  { level: 1.3, rh: 'G4+D4:16', ...roll('G') },
  { level: 1.36, rh: 'G4:2/1 E4:2/1 D5:2/4 C5:2/3 D5:2/4 G4:2/1 C5:2/3 G4:2/1', ...roll('Em') },
  { level: 1.38, rh: 'D5:2/3 G4:2/1 G5:2/5 G4:2/1 G5:2/5 G4:2/1 D5:2/3 G4:2/1', ...roll('Em') },
  { level: 1.36, rh: 'D5:2 E5:2 D5:2 E5:2 D5:4 B4:4', ...roll('Am') },
  { wedge: 'diminuendo', level: [1.3, 1.0], rh: 'C5+A4+E4:16', ...roll('Am') },
  // 收束：最后一句再说一遍，慢下来，停在 la do mi 上
  { cue: '渐慢', wedge: 'stop', dyn: 'mp', level: 0.85, tempo: '108@0 96@8', rh: 'D5:4/2 E5:4/3 D5:4 E5:4', ...walk('Am') },
  { level: [0.8, 0.65], tempo: '84@0 72@8', rh: 'D5:8 B4:8/1', lh: 'A2:4 E3:4 A2:4 E3:4', chords: 'Am@0', pedal: HALVES },
  { dyn: 'p', level: 0.6, tempo: '60@0', rh: 'C5+A4+E4:16^', lh: 'A2:4 E3:4 A3:8^', chords: 'Am@0', pedal: 'change@0 stop@16' },
];

writeScore(OUT, {
  title: '夜间巡航 × 爱乐之城 × 诀别书（串烧）',
  composer: '牛尾宪辅 / Justin Hurwitz / 邓垚',
  software: 'schwingt make-medley',
  tempo: 120,
  bars: [...cruise, ...sun, ...farewell],
});
