// 《归航》钢琴独奏。node scripts/make-medley-solo.mjs
// 与视频听写版共用 1、9、17、25 四个入口，独立生成，不改听写谱。
// 第 18、20 小节左手提前唱出「B A B A」，回到主题后再交还给右手。
import { fileURLToPath } from 'node:url';
import { writeScore } from './lib/score.mjs';

const out = fileURLToPath(new URL('../public/scores/medley-solo.musicxml', import.meta.url));
const half = 'change@0 change@8';
const lift = 'start@0 stop@6 start@10 stop@14';
const dance = 'start@8 stop@12';
const rising = 'start@0 stop@4 start@8 stop@12';

// 八分音符按 3 + 3 + 2 分组。低音、反拍和第四拍稍重。
// 双音段落改走四拍，右手穿插在旋律下面的两个音收轻。
const pulse = [1.1, .64, .73, .97, .72, .64, .9, .63];
// 再现时已有低音八度和中声部，留出音量给上方重复的旋律。
const repriseBass = [.83, .55, .63, .76, .54, .59, .72, .55];
const walk = [1.06, .68, .9, .66, .97, .69, .86, .76];
const wave = [1.07, .69, .78, .72, .91, .74, .73, .64];
const voice = [1, .82, .93, .85, 1.03, .85, .91, .85, 1.08, .85, .9, .96, 1, .82, .97, .84];

function bar(rh, lh, chords, strength, { bass = wave, reply = false, pedal = half, ...marks } = {}) {
  const [from, to] = Array.isArray(strength) ? strength : [strength, strength];
  const level = (pos, staff) => {
    const volume = from + (to - from) * pos / (marks.time === '5/4' ? 20 : 16);
    if (staff === 1) return volume * (reply && (pos === 2 || pos === 6) ? .66 : voice[pos % 16]);
    return volume * (pos % 2 ? .77 : bass[(pos / 2) % 8]);
  };
  return { rh, lh, chords, level, pedal, ...marks };
}

// 1–8  夜间巡航。右手同音下面换和声，左手在第二拍的后半拍接住重音。
const turn = 'B4:1/5 A4:1/4 B4:1 A4:1';
const cruise = [
  bar('r:2 E4:2/3 E4:2/2 E4+B3:2/4 E4:2/3 E4:2 D4+G3:2 E4:2~/5',
      'C2:2/5 G2:2/2 C3:2/1 E3+B2:3 r:1 G2:2 D3:2 G2:2',
      'Cmaj9@0', [.79, .94], { label: '夜间巡航', dyn: 'mp', bass: pulse, pedal: lift }),
  bar('E4:2 E4:2 E4:2 E4+C4:2 E4:2 E4:2 D4+A3:2 E4:2~',
      'D2:2 A2:2 D3:2 F#3+C3:3 r:1 A2:2 D3:2 A2:2',
      'D9@0', .94, { bass: pulse, pedal: lift }),
  bar('E4:2 E4:2 E4:2 E4+B3:2 E4:2 E4:2 D4+G3:2 F#4+B3:2~1',
      'E2:2 B2:2 E3:2 G3+D3:3 r:1 B2:2 D3:2 B2:2',
      'Em9@0', [.96, 1.02], { bass: pulse, pedal: lift }),
  bar('F#4:2 F#4:2/3 F#4:2 F#4+D4:2 E4+B3:2 F#4:2 G4+B3:2 E4:2~/1',
      'D2:2 A2:2 D3:2 F#3+A2:2 G2:2 D3:2 B2:2 G2:2',
      'D@0 G@8', [1.02, .89], { bass: pulse, pedal: 'start@0 change@8' }),

  bar(`E4:4 ${turn} B4+G4:2~1 B4+E4:2 G4:2/3 E4:2~/1`,
      'C2:2/5 G2:2/2 C3:2/1 E3:2/2 G3:2/1 E3:2 C3:2 G2:2',
      'Cmaj7@0', [1, 1.08], { dyn: 'mf' }),
  bar(`E4:4 ${turn} B4+F#4:2~1 B4+D4:2 G4:2 E4:2~`,
      'D2:2 A2:2 D3:2 F#3:2 A3:2 F#3:2 D3:2 C3:2',
      'D9@0', 1.02),
  bar(`E4:4 ${turn} B4+F#4+D#4:4 G4:2/3 F#4:2~/2`,
      'B2:2 F#3:2 A3:2 D3:2 B2:2 F#3:2 A3:2 B2:2',
      'Bm7@0 B7@8', [1.02, 1.13], { wedge: 'crescendo' }),
  bar(`F#4:4 ${turn} B4+G4:4 G4:2/2 E4:2/1`,
      'E2:2 B2:2 E3:2 G3:2 D3:2 G3:2 B3:2 D3:2',
      'Em9@0 Em7/D@8', [1.12, .88], { wedge: 'stop', pedal: 'change@0 change@8 stop@14' }),
];

// 9–16  爱乐之城。先用短双音衬出走动的低音，再让拇指在空拍里回答。
// 每句末的切分提前一个十六分音符，落到第四拍时仍然按住。
const lights = [
  bar('E5+C5:2/3 r:2 E5+C5:2 r:2 E5+C5:3/3 F#5+D5:1~/4 F#5+D5:2 G5+E5:2/5',
      'C3:2/5 G3+E3:2/1 B2:2/5 G3+E3:2 A2:2 E3:2 C3:2 C#3:2',
      'Cmaj7@0 Am7@8', 1.02, { label: '爱乐之城', tempo: '132@0', dyn: 'mf', bass: walk, pedal: dance }),
  bar('F#5+D5:2 r:2 F#5+D5:2 r:2 F#5+D5:3 G5+E5:1~ G5+E5:2 A5+F#5:2',
      'D3:2 C4+F#3:2 C3:2 A3+F#3:2 B2:2 F#3:2 A2:2 F#2:2',
      'D7@0 Bm7@8', [1.01, 1.08], { bass: walk, pedal: dance }),
  bar('B5+G5:2/3 r:2 B5+G5:2 r:2 B5+G5:3 D6+B5:1~/5 D6+B5:2 B5+G5:2/3',
      'G2:2 F#3+B2:2 A2:2 F#3+D3:2 B2:2 D3:2 D3:2 D#3:2',
      'Gmaj7@0 G/B@8', 1.08, { bass: walk, pedal: dance }),
  bar('G5+E5:2 r:2 G5+E5:2 r:2 G5+E5:3 B5+G5:1~ B5+G5:2 G5+E5:2',
      'E3:2 D4+G3:2 D3:2 B3+G3:2 C3:2 G3:2 B2:2 G2:2',
      'Em7@0 Cmaj7@8', [1.07, .97], { bass: walk, pedal: dance }),

  bar('E5+C5+A4:2/5 G4:2/1 E5+C5:2/4 B4:2/1 E5+C5+A4:3 F#5+D5:1~ F#5+D5:2 G5+E5:2',
      'A2:4 E3:2 A3:2 G3:2 E3:2 D3:2 C3:2',
      'Am9@0', [1.03, 1.11], { reply: true, pedal: rising, wedge: 'crescendo' }),
  bar('F#5+D5+A4:2 A4:2 F#5+D5:2 C5:2 F#5+D5+A4:3 G5+E5:1~ G5+E5:2 A5+F#5:2',
      'D2:4 A2:2 D3:2 F#3:2 D3:2 E3:2 F#3:2',
      'D9@0', [1.03, 1.09], { reply: true, pedal: rising }),
  bar('B5+G5+D5:2/5 B4:2/1 B5+G5:2 D5:2/1 B5+G5+D5:3 D6+B5:1~ D6+B5:2 B5+G5:2',
      'G2:4 D3:2 G3:2 F#3:2 D3:2 B2:2 D3:2',
      'Gmaj7@0', 1.16, { reply: true, pedal: rising, dyn: 'f', wedge: 'stop' }),
  bar('G5+E5+B4:2 B4:2 G5+E5:2 D5:2 G5+E5:3 B5+G5:1~ B5+G5:2 G5:1/4 E5:1/3',
      'E2:4 B2:2 E3:2 G3:2 F#3:2 E3:2 B2:2',
      'Em7@0', [1.1, .72], { reply: true, pedal: rising, tempo: '124@8 108@12' }),
];

// 17–24  诀别书。第一句放开一些，右手长音下面的旋律由左手接过去。
// 第二句把重复音变成回音和邻音。第 24 小节的第五拍先弹属七，再留半拍空白。
const echo = 'B3:1/1 A3:1/2 B3:1 A3:1';
const farewell = [
  bar('B4+G4:2/2 E5:2/5 B4:2~ B4+G4:2 B4+E4:2 G4:2~ G4+E4:2 B4:2',
      'C2:2 G2:2 C3:2 E3:2 G3:2 E3:2 C3:2 G2:2',
      'Cmaj7@0', [.78, .89], { label: '诀别书', dyn: 'p', tempo: '114@0', pedal: 'start@0 change@8' }),
  bar('B4+G4:2 A4+F#4:2~1 A4:2 G#4+E4:2/3 A4+F#4:4/4 r:4',
      `C3:2 D3:2 F#3:2 E3:2 D3:2 F#3:2 ${echo}`,
      'D7/C@0', [.89, .81], { bass: [1, .74, .82, .7, .91, .74, 1.2, 1.19], pedal: 'change@0 change@6 change@8 stop@12' }),
  bar('A4+F#4:2/2 D5:2/5 A4:2~ A4+F#4:2 A4+F#4:2 D4:1/1 F#4:1/2 F#4+D4:2 A4:2',
      'B2:2 F#3:2 B3:2 A3:2 F#3:2 D3:2 B2:2 A2:2',
      'Bm7@0', [.9, .99], { pedal: 'start@0 change@8' }),
  bar('A4+F#4:2 E4:1/1 G4:1/3 G4+E4:2 F#4+D4:2 G4+E4:8',
      `E2:2 B2:2 E3:2 G3:2 ${echo} G3:2/3 E3:2/5`,
      'Em@0', [.96, .82], { bass: [1, .68, .75, .84, 1.22, 1.21, 1.17, 1.08], pedal: 'change@0 change@8 change@12' }),

  bar('B4+G4:2 E5+B4:1/5 D5:1/4 E5+B4+G4:2 B4+G4:1 A4:1 B4+E4:2 G4:1 F#4:1 G4+E4:2 B4+G4:2',
      'A2:2 E3:2 A3:2 C4:2 B3:2 A3:2 E3:2 C3:2',
      'Am9@0', [.97, 1.07], { dyn: 'mf', wedge: 'crescendo', tempo: '120@0' }),
  bar('B4+G4:2 A4+F#4:1 G4:1 A4+F#4:2 G#4+E4:2 A4+F#4:4 F#4+D4:2 A4:1/2 B4:1/3',
      'D2:2 A2:2 D3:2 E3:2 F#3:2 A3:2 F#3:2 D3:2',
      'D9@0', [1.04, 1.1], { pedal: 'change@0 change@6 change@8 change@12' }),
  bar('A4+F#4:2 D5+A4:1 C5:1 D5+A4:2 A4:1 G4:1 F#4+D4:2 D5+A4:2 D5+B4+F#4:2 F#5+A4:2/5',
      'B2:2 F#3:2 B3:2 A3:2 F#3:2 D3:2 B2:2 D#3:2',
      'Bm7@0 B7@14', [1.1, 1.21], { tempo: '124@0', pedal: 'change@0 change@8 change@14' }),
  bar('E5:1/3 F#5:1/4 E5:1 F#5:1 E5+B4:2/3 D5+A4:2 E5+B4+G4:4/5 G4:1/1 B4:1/2 E5:1/3 G5:1/5 F#5+D#5+A4:2 r:2',
      'E2:2 B2:2 E3:2 F#3:2 G3:4 B2:4 B2+B1:2 r:2',
      'Em9@0 B7@16', [1.18, 1.05], { time: '5/4', dyn: 'f', wedge: 'stop', tempo: '118@8 96@16', pedal: 'change@0 change@4 change@8 change@16 stop@18' }),
];

// 25–32  再现。旋律高八度，重复音下的声部反向走，低音重新咬住 3 + 3 + 2。
// 最后两小节右手沿升 F、D、A 回到中音区。第一次的半拍收尾在这里放宽。
const highTurn = 'B5:1/5 A5:1/4 B5:1 A5:1';
const home = [
  bar('r:2 E5+B4+G4:2/5 E5:2 E5+C5:2 E5:2 E5+B4:2 D5+G4:2 E5:2~',
      'C3+C2:2 G2:2 C3:2 E3+B2:2 G3:2 E3:2 D3:2 G2:2',
      'Cmaj9@0', 1.17, { label: '夜间巡航 · 归航', time: '4/4', dyn: 'f', tempo: '128@0', bass: repriseBass, pedal: 'start@0 change@8' }),
  bar('E5+A4:2 E5:2 E5:2 E5+C5:2 E5:2 E5+A4:2 D5+F#4:2 E5:2~',
      'D3+D2:2 A2:2 D3:2 F#3+C3:2 A3:2 F#3:2 D3:2 A2:2',
      'D9@0', [1.13, 1.17], { bass: repriseBass }),
  bar('E5+G4:2 E5:2 E5:2 E5+B4:2 E5:2 E5+G4:2 D5+B4+F#4:2 F#5+B4:2~1',
      'E3+E2:2 B2:2 E3:2 G3+D3:2 B3:2 G3:2 F#3:2 B2:2',
      'Em9@0', [1.14, 1.18], { bass: repriseBass }),
  bar('F#5+A4:2 F#5:2 F#5:2 F#5+D5:2 E5+B4:2 F#5:2 G5+D5+B4:2 E5:2~',
      'F#2:2 A2:2 D3:2 F#3+D3:2 G2:2 D3:2 G3+B2:2 G2:2',
      'D/F#@0 G@8', 1.13, { bass: repriseBass }),

  bar(`E5:4 ${highTurn} B5+G5+E5:2~1 B5+D5:2 G5+E5:2 E5+B4:2~1`,
      'C3+C2:2 G2:2 C3:2 E3:2 G3:2 E3:2 D3:2 G2:2',
      'Cmaj9@0', [1.16, 1.22], { dyn: 'ff', bass: repriseBass }),
  bar(`E5:4 ${highTurn} B5+F#5+D5:2~1 B5+C5:2 G5+E5:2 F#5+D5:2~1`,
      'D3+D2:2 A2:2 D3:2 F#3:2 A3:2 F#3:2 D3:2 C3:2',
      'D9@0', [1.18, .98], { wedge: 'diminuendo', tempo: '120@8', bass: repriseBass }),
  bar('F#5:2 D5:1/3 A4:1/1 B4:1/3 A4:1/2 B4:1 A4:1 B4+F#4+D#4:4 G4+E4:2 F#4+D#4:2~1',
      'B2:2 F#3:2 B3:2 A3:2 B2:2 F#3:2 A3:2 B2:2',
      'Bm7@0 B7@8', [.99, .82], { tempo: '112@0 104@8', pedal: 'change@0 change@8 change@12 change@14' }),
  bar('F#4+B3:2 E4:2 B4:1/5 A4:1/4 B4:1 A4:1 B4+G4:2 G4+E4:2 E4+B3+G3:4^',
      'E2:2 B2:2 E3:2 F#3:2 E3:2 B2:2 E3+E2:4^',
      'Em9@0 Em@12', [.81, .58], { dyn: 'p', wedge: 'stop', tempo: '96@0 76@8 46@12', pedal: 'change@0 change@8 change@12 stop@16' }),
];

writeScore(out, {
  title: '归航 · 钢琴独奏（夜间巡航 × 爱乐之城 × 诀别书）',
  composer: '牛尾宪辅 / Justin Hurwitz / 邓垚',
  software: 'schwingt make-medley-solo',
  key: 1,
  mode: 'minor',
  tempo: 126,
  bars: [...cruise, ...lights, ...farewell, ...home],
});
