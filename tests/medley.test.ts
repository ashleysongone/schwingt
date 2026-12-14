import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/model/musicxml';
import { Timeline } from '../src/model/timeline';

const xml = readFileSync(resolve(__dirname, '../public/scores/medley.musicxml'), 'utf8');
const score = parseMusicXml(xml);
const tl = new Timeline(score);
const attacks = (bar: number, track = 0) => score.notes.filter((n) => n.track === track && n.measure === bar - 1);
const keys = (bar: number, start: number, track = 0) =>
  attacks(bar, track).filter((n) => n.start === start).map((n) => n.midi).sort((a, b) => a - b);

describe('夜间巡航 × 爱乐之城 × 诀别书 · 视频听写', () => {
  it('原调、原速，四段与视频的钢琴入口对齐', () => {
    expect(score.measures).toHaveLength(32);
    expect(score.measures.every((m) => m.fifths === 1 && m.mode === 'minor')).toBe(true);
    expect(score.measures.flatMap((m) => m.tempos)).toEqual([{ offset: 0, bpm: 132 }]);
    // 原声有短引子。谱从第一下钢琴算起，演奏落点允许有少量偏移。
    for (const [bar, second] of [[1, 3.08], [9, 17.60], [17, 32.13], [25, 47.14]]) {
      const actual = 3.08 + tl.secAt(tl.segments[bar - 1].start);
      expect(Math.abs(actual - second)).toBeLessThan(0.06);
    }
  });

  it('夜间巡航低音先入，反拍起旋律，末段回到同一主题', () => {
    for (const first of [1, 25]) {
      expect(keys(first, 0, 1)).toEqual([36, 48]);
      expect(keys(first, 0)).toEqual([]);
      expect(attacks(first).map((n) => n.midi)).toEqual([64, 64, 64, 64, 64, 62, 64]);
      expect(attacks(first).at(-1)).toMatchObject({ start: 3.5, dur: 1 });
      expect(attacks(first + 4).map((n) => n.midi)).toEqual([71, 69, 71, 69, 71, 67, 64]);
      expect(attacks(first + 7).at(-1)).toMatchObject({ start: 3.5, midi: 64 });
    }
  });

  it('爱乐之城两遍的高音双音和提前进入的切分音，连线处不再敲键', () => {
    for (const first of [9, 13]) {
      expect(keys(first, 0)).toEqual([72, 76]);
      expect(keys(first, 2.75)).toEqual([74, 78]);
      expect(keys(first, 3)).toEqual([]);
      expect(keys(first, 3.5)).toEqual([76, 79]);
      expect(keys(first + 2, 2.75)).toEqual([83, 86]);
      expect([0, 1, 2, 3].map((i) => keys(first + i, 0, 1))).toEqual([[36], [38], [43], [40]]);
      expect(keys(first + 2, 0.5, 1)).toEqual([50, 55]);
    }
  });

  it('诀别书保留两次升 G 经过音，第二句向上接入高音交替', () => {
    expect(keys(17, 0)).toEqual([67, 71]);
    for (const bar of [18, 22]) {
      expect(keys(bar, 1.5)).toEqual([64, 68]);
      expect(keys(bar, 2)).toEqual([66, 69]);
    }
    expect(keys(20, 2)).toEqual([64, 67]);
    expect(attacks(24).map((n) => n.midi)).toEqual([76, 78, 76, 78, 76, 74, 76]);
  });

  it('第 24 小节的鼓花占一拍，循环跨过转场时第 25 小节仍落在正拍', () => {
    expect(tl.total).toBe(129);
    for (const m of score.measures) {
      const beats = m.index === 23 ? 5 : 4;
      expect([m.beats, m.beatType, m.duration]).toEqual([beats, 4, beats]);
    }
    const cut = new Timeline(score, { from: 23, to: 24 });
    expect(cut.total).toBe(9);
    expect(cut.clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([0, 5]);
    expect(cut.notes.some((n) => n.start < 5 && n.soundEnd > 4)).toBe(false);
    expect(cut.notes.filter((n) => n.start === 5).map((n) => n.note.midi)).toEqual([36, 48]);
  });
});
