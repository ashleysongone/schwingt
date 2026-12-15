import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { beatMap, practiceRegion } from '../src/model/beatMap';
import { parseMusicXml } from '../src/model/musicxml';
import { splitDots } from '../src/model/solfege';
import { splitPoint, Timeline } from '../src/model/timeline';
import type { Score } from '../src/model/types';
import { waitSteps } from '../src/model/waitMode';

const read = (id: string) => parseMusicXml(readFileSync(resolve(__dirname, `../public/scores/${id}.musicxml`), 'utf8'));
const song = read('fanfangxiang-de-zhong-custom');
const solo = read('medley-solo');
const labels = (hand: string[]) => hand.map((n) => splitDots(n).text);

describe('选段简谱合拍图', () => {
  it('从单个小节合练 2、4 小节，也能手动选起点和回到整段', () => {
    const base = { from: 5, to: 12 };
    const m = song.measures;
    expect(practiceRegion(base, 6, 1, m, true)).toEqual({ from: 6, to: 6 });
    expect(practiceRegion(base, 6, 2, m, true)).toEqual({ from: 5, to: 6 });
    expect(practiceRegion(base, 6, 2, m)).toEqual({ from: 6, to: 7 });
    expect(practiceRegion(base, 7, 4, m, true)).toEqual({ from: 5, to: 8 });
    expect(practiceRegion(base, 10, 'all', m)).toEqual(base);
    expect(practiceRegion(base, m.length - 1, 4, m).to).toBe(m.length - 1);
    expect(practiceRegion({ from: 17, to: 17 }, 17, 2, m, true)).toEqual({ from: 17, to: 18 });
  });

  it('主歌第 6–9 小节按四格数一拍，按住的手不算作落键', () => {
    const bars = beatMap(new Timeline(song, { from: 5, to: 8 }));
    expect(bars.map((b) => song.measures[b.measure].section)).toEqual(Array(4).fill('主歌'));
    expect(bars.map((b) => b.beats.flat().length)).toEqual([16, 16, 16, 16]);
    const first = bars[0].beats.flat();
    expect(first.map((c) => c.count).join('')).toBe('一哒和啊二哒和啊三哒和啊四哒和啊');
    expect(first.map((c) => c.press).join('')).toBe('合·右右左·右·合·右右左·右·');
    expect(first[2].hands.map(labels)).toEqual([['2'], ['—']]);
  });

  it('第 18 小节的升号、高低音点、和弦与双手错开的落键', () => {
    const cells = beatMap(new Timeline(song, { from: 17, to: 18 }))[0].beats.flat();
    expect(song.measures[17].section).toBe('导歌');
    expect(splitDots(cells[0].hands[1][0])).toEqual({ text: '♯4', dots: -2 });
    expect([0, 2, 4, 6].map((i) => cells[i].hands[0][0])).toEqual(['6', '7', '6', '6']);
    expect(cells[8].hands.map(labels)).toEqual([['7', '5', '3'], ['4']]);
    expect(cells[10].hands.map(labels)).toEqual([['—'], ['1']]);
    expect(cells[10].press).toBe('左');
    expect(cells[12].hands[0].map(splitDots)).toEqual([
      { text: '1', dots: 1 }, { text: '6', dots: 0 }, { text: '4', dots: 0 },
    ]);
  });

  it('副歌延音线只按一次，单独练下一小节时仍然区分长音和补按的音', () => {
    const both = beatMap(new Timeline(song, { from: 21, to: 22 }));
    expect(labels(both[0].beats[2][0].hands[0])).toEqual(['—', '7', '5']);
    const single = new Timeline(song, { from: 22, to: 22 });
    const opening = beatMap(single)[0].beats[0][0];
    expect(opening.hands).toEqual(both[1].beats[0][0].hands);
    expect(labels(opening.hands[0])).toEqual(['—', '6', '3']);
    expect(waitSteps(single, new Set([0]))[0].keys).toHaveLength(2);
  });

  it('单练前后两拍会同时裁剪声音、预期按键和光标，拍号仍按原谱数', () => {
    const all = new Timeline(song, { from: 17, to: 17 });
    const first = new Timeline(song, { from: 17, to: 17, half: 'first' });
    const second = new Timeline(song, { from: 17, to: 17, half: 'second' });
    expect([first.total, second.total]).toEqual([2, 2]);
    expect(first.notes.every((n) => n.start < 2 && n.soundEnd <= 2)).toBe(true);
    expect(second.notes.every((n) => n.note.start >= 2 && n.start === n.note.start - 2)).toBe(true);
    expect([...first.notes, ...second.notes].map((n) => n.note.id)).toEqual(all.notes.map((n) => n.note.id));
    expect(second.locate(0)).toMatchObject({ measure: 17, offset: 2 });
    expect(second.secAt(2)).toBeCloseTo(120 / 88);
    expect(second.clicks).toEqual([{ beat: 0, accent: false }, { beat: 1, accent: false }]);
    expect(beatMap(second)[0].beats.map((b) => b[0].count)).toEqual(['三', '四']);
    expect(waitSteps(second, new Set([0, 1])).map((s) => s.beat)).toEqual([0, .5, 1, 1.5]);
  });

  it('逐格核对两首曲子的所有落键和等我弹，保留五拍小节', () => {
    for (const score of [song, solo]) {
      const tl = new Timeline(score, { from: 0, to: score.measures.length - 1 });
      const bars = beatMap(tl);
      const cells = bars.flatMap((b) => b.beats.flat());
      expect(cells.reduce((s, c) => s + c.duration, 0)).toBeCloseTo(tl.total);
      if (score === solo) expect(bars[23].beats).toHaveLength(5);
      for (const hand of [0, 1]) {
        const times = cells.filter((c) => c.press === '合' || c.press === (hand ? '左' : '右')).map((c) => c.beat);
        expect(times).toEqual(waitSteps(tl, new Set([hand])).map((s) => s.beat));
      }
    }
  });

  it('复拍子、三连音、休止、弱起和半小节内的速度变化', () => {
    const fixture = (beats: number, beatType: number, duration: number, onsets: number[]): Score => ({
      ...song,
      measures: [{ ...song.measures[0], beats, beatType, duration, nominal: beats * 4 / beatType,
        implicit: duration < beats * 4 / beatType, pedals: [], tempos: [{ offset: 1, bpm: 84 }, { offset: 2.5, bpm: 72 }] }],
      notes: onsets.map((start, id) => ({ ...song.notes[0], id, start, measure: 0, dur: .25, track: 0 })),
    });
    const compound = fixture(6, 8, 3, [0, .5, 1, 1.5, 2, 2.5]);
    expect(beatMap(new Timeline(compound))[0].beats.map((b) => b.length)).toEqual([3, 3]);
    const triple = fixture(4, 4, 4, [0, 1 / 3, 2 / 3]);
    const bar = beatMap(new Timeline(triple))[0];
    expect(bar.beats[0].map((c) => c.press)).toEqual(['右', '右', '右']);
    expect(bar.beats[1][0].hands).toEqual([['0'], ['0']]);
    const last = new Timeline(triple, { from: 0, to: 0, half: 'second' });
    expect([last.bpmAt(0), last.bpmAt(.5)]).toEqual([84, 72]);
    const pickup = fixture(4, 4, .5, [0]);
    expect(splitPoint(pickup.measures[0])).toBeUndefined();
    expect(beatMap(new Timeline(pickup))[0].beats.flat().map((c) => c.count)).toEqual(['和', '啊']);
  });
});
