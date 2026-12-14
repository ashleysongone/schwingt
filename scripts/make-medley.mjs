// 按参考视频的钢琴声部听写。node scripts/make-medley.mjs
// 第一拍对齐视频约 3.08 秒。按十六分音符取整，省去钢琴入场前的鼓和片尾提示音。
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeScore } from './lib/score.mjs';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/scores/medley.musicxml');
const four = (beat) => Array(4).fill(beat).join(' ');

// 1–8、25–32  夜间巡航。低音先入，右手从第一拍后半拍开始，
// 句末的音延到下一小节。左手八度重复，反拍弹轻。
const octaves = (root) => four(`${root}3+${root}2:2 ${root}3+${root}2:2`);
const pulse = (strength) => (pos, staff) => {
  if (staff === 2) return strength * [0.94, 0.64, 0.76, 0.65, 0.88, 0.68, 0.78, 0.68][pos / 2];
  if (pos % 2) return strength * 0.84;
  return strength * (pos === 8 || pos === 14 ? 1.1 : 1);
};
const turn = 'B4:1/5 A4:1/4 B4:1 A4:1 B4:4 G4:2/3';
function cruise(reprise) {
  const phrase = [
    'r:2 E4:2/3 E4:2 E4:2 E4:2 E4:2 D4:2/2 E4:2~',
    'E4:2 E4:2 E4:2 E4:2 E4:2 E4:2 D4:2 E4:2~',
    'E4:2 E4:2 E4:2 E4:2 E4:2 E4:2 D4:2/1 F#4:2~/3',
    'F#4:2 F#4:2 F#4:2 F#4:2 E4:2/2 F#4:2 G4:2/4 E4:2~/1',
    `E4:4 ${turn} E4:2~`,
    `E4:4 ${turn} E4:2~`,
    `E4:4 ${turn} F#4:2~`,
    `F#4:4 ${turn} E4:2/1`,
  ];
  return phrase.map((rh, i) => {
    const chord = ['C', 'D', 'Em', 'Em'][i % 4];
    const bar = {
      rh, lh: octaves(chord[0]), chords: chord + '@0',
      level: pulse((reprise ? 1.08 : 1) * [1, 0.98, 1, 1.04, 1.05, 1.02, 1.04, 1.06][i]),
    };
    if (i === 0) {
      bar.label = reprise ? '夜间巡航 · 再现' : '夜间巡航';
      bar.dyn = reprise ? 'f' : 'mf';
      if (reprise) bar.time = '4/4';
    }
    if (i === 7 && reprise) bar.pedal = 'start@12 stop@16';
    return bar;
  });
}

// 9–16  La La Land。前两拍短奏，第三拍末的双音提前一个十六分进入，
// 跨过第四拍，再在后半拍接下一组。两遍都在同一音区。
function doubleNotes(chord, bass, answer, first, pickup, last, strength) {
  return {
    chords: chord + '@0',
    lh: four(`${bass}:2 ${answer}:2`),
    rh: `${first}:2 r:2 ${first}:2 r:2 ${first}:3 ${pickup}:1~ ${pickup}:2 ${last}:2`,
    level: (pos, staff) => strength * (staff === 2 ? (pos % 4 ? 0.77 : 0.96)
      : pos === 8 ? 1.14 : pos === 11 ? 1.03 : pos === 14 ? 0.97 : 1),
    pedal: 'start@8 stop@14',
  };
}
function laLaLand(second) {
  const v = second ? 1.12 : 1.08;
  return [
    { ...doubleNotes('C', 'C2', 'C3+G2', 'E5+C5', 'F#5+D5', 'G5+E5', v),
      ...(second ? {} : { label: '爱乐之城', dyn: 'f' }) },
    doubleNotes('D', 'D2', 'D3+A2', 'F#5+D5', 'G5+E5', 'A5+F#5', v),
    doubleNotes('G', 'G2', 'G3+D3', 'B5+G5', 'D6+B5', 'B5+G5', v),
    doubleNotes('Em', 'E2', 'E3+B2', 'G5+E5', 'B5+G5', 'G5+E5', v),
  ];
}

// 17–24  诀别书。反拍的双音跟随低音换位，右手每组的短音弹轻。
// 约 34.65 和 41.94 秒都能听到升 G 回到 A。第二句的末尾向上翻到升 F。
const broken = (low, upper) => {
  const half = `${low}:2 ${upper}:2 r:2 ${upper}:2`;
  return `${half} ${half}`;
};
const accents = [1.11, 1, 0.87, 0.95, 1.08, 0.89, 0.83, 0.98];
const answer = (v) => (pos, staff) => {
  if (staff === 2) return v * (pos % 4 ? 0.73 : 1.11);
  return v * (pos % 2 ? 0.65 : accents[pos / 2]);
};
const call = { chords: 'Cmaj7@0', lh: broken('C3', 'C4+G3'), pedal: 'start@0 stop@2 start@12 stop@16' };
const replyBass = 'C3:2 A3+F#3:2 r:2 A3+F#3:2 C3:2 A3+F#3:2';
const farewell = [
  {
    ...call, label: '诀别书', dyn: 'mf', level: answer(0.93),
    rh: 'B4+G4:2 E5+B4:1 E5+B4:1 B4:2 B4+G4:1 B4:1 B4+G4:2 G4+E4:1 G4+E4:1 G4:2 B4+G4:2',
  },
  {
    chords: 'D7/C@0', level: answer(0.9), lh: replyBass + ' r:4',
    rh: 'B4+G4:2 A4+F#4:1 A4+F#4:1 A4:2 G#4+E4:2 A4+F#4:2 A4:2 r:4',
  },
  {
    chords: 'Bm7@0', level: answer(0.92), lh: broken('B2', 'A3+F#3'),
    rh: 'A4+F#4:2 D5+A4:1 D5+A4:1 A4:2 A4+F#4:2 A4+F#4:2 D4:1 F#4+D4:1 F#4+D4:2 A4+F#4:2',
  },
  {
    chords: 'Em/B@0', level: answer(0.89), lh: broken('B2', 'G3+E3'),
    rh: 'A4+F#4:2 E4:1 G4+E4:1 G4+E4:2 F#4+D4:2 G4+E4:8',
    pedal: 'start@8 stop@16',
  },
  {
    ...call, level: answer(0.99),
    rh: 'B4+G4:2 E5+B4:1 E5+B4:1 E5+B4:2 B4+G4:1 B4:1 B4+G4:2 G4+E4:1 G4+E4:1~ G4+E4:2 B4+G4:2',
  },
  {
    chords: 'D7/C@0', level: answer(0.94), lh: replyBass + ' r:2 D3:2',
    rh: 'B4+G4:2 A4+F#4:1 A4+F#4:1~ A4+F#4:2 G#4+E4:2 A4+F#4:2 A4:2 F#4+D4:2 r:2',
  },
  {
    chords: 'Bm7@0', level: answer(1.02), lh: broken('B2', 'A3+F#3'),
    rh: 'A4+F#4:2 D5+A4:1 D5+A4:1 A4:2 A4+F#4:1 A4:1 F#4:2 D5+A4:2 D5:2 F#5+A4:2',
  },
  {
    // 鼓花比常规四拍多一拍。钢琴的最后一次低音落在第四拍后半拍，留出第五拍。
    time: '5/4', chords: 'Em@0 D@14', dyn: 'f',
    rh: 'E5:1/2 F#5:1/3 E5:1 F#5:1 E5:2 D5:2/1 E5:6 r:2 r:4',
    lh: 'E3+E2:4 E3+E2:4 E3+E2:6 D3+D2:2 r:4',
    pedal: 'start@8 stop@14', level: (pos, staff) => staff === 2 ? 1 : pos === 8 ? 1.27 : 1.13,
  },
];

writeScore(OUT, {
  title: '夜间巡航 × 爱乐之城 × 诀别书（串烧）',
  composer: '牛尾宪辅 / Justin Hurwitz / 邓垚',
  software: 'schwingt make-medley',
  key: 1,
  mode: 'minor',
  tempo: 132,
  bars: [...cruise(false), ...laLaLand(false), ...laLaLand(true), ...farewell, ...cruise(true)],
});
