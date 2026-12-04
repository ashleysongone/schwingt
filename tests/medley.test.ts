import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/model/musicxml';
import { Timeline } from '../src/model/timeline';

// scripts/make-medley.mjs 生成的串烧：守住几条不该变的性质
const xml = readFileSync(resolve(__dirname, '../public/scores/medley.musicxml'), 'utf8');

describe('夜间巡航 × 爱乐之城 × 诀别书 串烧', () => {
  const score = parseMusicXml(xml);
  const right = score.notes.filter((n) => n.track === 0);
  const left = score.notes.filter((n) => n.track === 1);
  const melody = (bar: number): number[] => right.filter((n) => n.measure === bar - 1).map((n) => n.midi);
  const loudest = (bar: number): number => Math.max(...right.filter((n) => n.measure === bar - 1).map((n) => n.level ?? 1));

  it('39 小节，全曲 4/4，只有结尾三小节慢下来', () => {
    expect(score.measures).toHaveLength(39);
    for (const m of score.measures) expect([m.beats, m.beatType, m.duration]).toEqual([4, 4, 4]);
    expect(new Timeline(score).total).toBe(39 * 4);
    expect(score.measures[0].tempos).toEqual([{ offset: 0, bpm: 120 }]);
    const changes = score.measures.flatMap((m, i) => (i > 0 && m.tempos.length ? [i + 1] : []));
    expect(changes).toEqual([37, 38, 39]);
  });

  it('全在白键上，两只手分在中央 C 两边', () => {
    expect(score.notes.every((n) => n.alter === 0)).toBe(true);
    expect(Math.min(...right.map((n) => n.midi))).toBeGreaterThanOrEqual(60);
    expect(Math.max(...left.map((n) => n.midi))).toBeLessThanOrEqual(60);
  });

  it('左手不跳：只有 F、G、A 三个挨着的手位，每个手位不超过八度；右手同时最多三个音、在六度以内', () => {
    for (let bar = 0; bar < score.measures.length; bar++) {
      const here = left.filter((n) => n.measure === bar).map((n) => n.midi);
      expect([41, 43, 45]).toContain(Math.min(...here));
      expect(Math.max(...here) - Math.min(...here)).toBeLessThanOrEqual(12);
    }
    const groups = new Map<string, number[]>();
    for (const n of right) groups.set(`${n.measure}:${n.start}`, [...(groups.get(`${n.measure}:${n.start}`) ?? []), n.midi]);
    for (const midis of groups.values()) {
      expect(midis.length).toBeLessThanOrEqual(3);
      expect(Math.max(...midis) - Math.min(...midis)).toBeLessThanOrEqual(9);
    }
  });

  it('三首的顺序和开头', () => {
    // 夜间巡航：la 敲六下，让到 sol，再回来
    expect(melody(1)).toEqual([69, 69, 69, 69, 69, 69, 67, 69]);
    // 爱乐之城：fa la do do fa fa la do do；第二遍高八度
    expect(melody(13)).toEqual([65, 69, 72, 72, 65, 65, 69, 72, 72]);
    expect(melody(17)).toEqual(melody(13).map((m) => m + 12));
    // 诀别书：la（带和弦）mi re mi re｜mi 高音la mi re
    expect(melody(21).filter((m) => m >= 69)).toEqual([69, 76, 74, 76, 74]);
    expect(melody(22)).toEqual([76, 81, 76, 74]);
    // 加花段：拇指守着 la
    expect(melody(30)).toEqual([76, 69, 81, 69, 76, 69, 74, 69]);
  });

  it('力度一路往上推，诀别书加花那段最响，结尾收回去', () => {
    expect(loudest(1)).toBeLessThan(loudest(5));
    expect(loudest(5)).toBeLessThan(loudest(9));
    expect(loudest(9)).toBeLessThan(loudest(13));
    expect(loudest(13)).toBeLessThan(loudest(17));
    expect(loudest(34)).toBe(Math.max(...right.map((n) => n.level ?? 1)));
    expect(loudest(39)).toBeLessThan(loudest(1));
  });
});
