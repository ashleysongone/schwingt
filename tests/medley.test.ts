import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/model/musicxml';
import { Timeline } from '../src/model/timeline';

// scripts/make-medley.mjs 生成的串烧：守住几条不该变的性质
const xml = readFileSync(resolve(__dirname, '../public/scores/medley.musicxml'), 'utf8');

describe('夜间巡航 × 诀别书 × 爱乐之城 串烧', () => {
  const score = parseMusicXml(xml);
  const right = score.notes.filter((n) => n.track === 0);
  const left = score.notes.filter((n) => n.track === 1);

  it('58 小节，中间换拍号：3/4 → 4/4 → 3/4 → 4/4', () => {
    expect(score.measures).toHaveLength(58);
    const beats = score.measures.map((m) => m.beats);
    expect(beats.slice(0, 8).every((b) => b === 3)).toBe(true);
    expect(beats.slice(8, 39).every((b) => b === 4)).toBe(true);
    expect(beats.slice(39, 55).every((b) => b === 3)).toBe(true);
    expect(beats.slice(55).every((b) => b === 4)).toBe(true);
    for (const m of score.measures) expect(m.duration).toBe(m.beats);
    // 每小节两只手都刚好填满
    const tl = new Timeline(score);
    expect(tl.total).toBe(8 * 3 + 31 * 4 + 16 * 3 + 3 * 4);
  });

  it('全在白键上，两只手分在中央 C 两边', () => {
    expect(score.notes.every((n) => n.alter === 0)).toBe(true);
    for (const m of score.measures) expect(m.fifths).toBe(0);
    expect(Math.min(...right.map((n) => n.midi))).toBeGreaterThanOrEqual(60);
    expect(Math.max(...left.map((n) => n.midi))).toBeLessThanOrEqual(60);
  });

  it('两只手一个手位都不超过八度，右手同时最多三个音、在六度以内', () => {
    const groups = new Map<string, number[]>();
    for (const n of right) groups.set(`${n.measure}:${n.start}`, [...(groups.get(`${n.measure}:${n.start}`) ?? []), n.midi]);
    for (const midis of groups.values()) {
      expect(midis.length).toBeLessThanOrEqual(3);
      expect(Math.max(...midis) - Math.min(...midis)).toBeLessThanOrEqual(9);
    }
    for (let bar = 0; bar < score.measures.length; bar++) {
      const here = left.filter((n) => n.measure === bar).map((n) => n.midi);
      expect(Math.max(...here) - Math.min(...here)).toBeLessThanOrEqual(12);
    }
  });

  it('三个主题的开头', () => {
    const melody = (bar: number): number[] => right.filter((n) => n.measure === bar - 1).map((n) => n.midi);
    // 爱乐之城：mi la ti do ti la
    expect(melody(1)).toEqual([76, 81, 83, 84, 83, 81]);
    // 夜间巡航：la 敲六下，让到 sol，再回来
    expect(melody(9)).toEqual([69, 69, 69, 69, 69, 69, 67, 69]);
    // 诀别书：la mi re mi re mi 高音la mi re
    expect(melody(30)).toEqual([69, 76, 74, 76, 74, 76, 81, 76, 74]);
    // 爱乐之城再现
    expect(melody(40)).toEqual(melody(1));
  });

  it('力度：引子最轻，夜间巡航一路推到最响，诀别书静下来，尾声收回去', () => {
    const loudest = (bar: number): number => Math.max(...right.filter((n) => n.measure === bar - 1).map((n) => n.level ?? 1));
    expect(loudest(1)).toBeLessThan(loudest(9));
    expect(loudest(9)).toBeLessThan(loudest(13));
    expect(loudest(13)).toBeLessThan(loudest(17));
    expect(loudest(17)).toBeLessThan(loudest(21));
    expect(loudest(28)).toBe(Math.max(...right.map((n) => n.level ?? 1)));
    expect(loudest(30)).toBeLessThan(loudest(9));
    expect(loudest(58)).toBeLessThan(loudest(1));
  });
});
