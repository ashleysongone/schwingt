import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/model/musicxml';
import { Timeline } from '../src/model/timeline';

const read = (id: string) => parseMusicXml(readFileSync(resolve(__dirname, `../public/scores/${id}.musicxml`), 'utf8'));
const video = read('medley');
const solo = read('medley-solo');
const tl = new Timeline(solo);

// 只取新起音的最高音，不把延音线的后半段算成第二次落键。
function line(score: typeof solo, bar: number, offsets: number[], track = 0) {
  const notes = score.notes.filter((n) => n.measure === bar - 1 && n.track === track);
  return offsets.map((at) => Math.max(...notes.filter((n) => n.start === at).map((n) => n.midi)));
}

describe('归航 · 钢琴独奏', () => {
  it('能和视频版逐小节对照，换段时独立变速', () => {
    expect(solo.title).toContain('归航');
    expect(solo.title).not.toBe(video.title);
    expect(solo.tracks).toHaveLength(2);
    expect(tl.segments).toEqual(new Timeline(video).segments);
    expect([0, 8, 16, 24].map((i) => tl.bpmAt(tl.segments[i].start))).toEqual([126, 132, 114, 128]);
    const cut = new Timeline(solo, { from: 22, to: 27 });
    expect(cut.total).toBe(25);
    expect(cut.notes.some((n) => n.start === 8)).toBe(true);
    expect(cut.notes.some((n) => n.start < 9 && n.soundEnd > 8.5)).toBe(false);
    expect(cut.bpmAt(9)).toBe(128);
  });

  it('保留反拍起句和高音切分，左手在诀别书里预告夜间巡航，再现时高八度', () => {
    const opening = [.5, 1, 1.5, 2, 2.5, 3, 3.5];
    expect(line(solo, 1, opening)).toEqual(line(video, 1, opening));
    expect(line(solo, 25, opening)).toEqual(line(video, 1, opening).map((n) => n + 12));
    for (let bar = 9; bar <= 16; bar++) {
      const syncopation = [0, 1, 2, 2.75, 3.5];
      expect(line(solo, bar, syncopation)).toEqual(line(video, bar, syncopation));
    }
    const echo = line(video, 5, [1, 1.25, 1.5, 1.75]).map((n) => n - 12);
    expect(line(solo, 18, [3, 3.25, 3.5, 3.75], 1)).toEqual(echo);
    expect(line(solo, 20, [2, 2.25, 2.5, 2.75], 1)).toEqual(echo);
  });

  it('连线按住时双手仍然错开，每只手同时至多跨八度', () => {
    for (const at of tl.steps) {
      const active = tl.activeAt(at);
      const notes = (track: number) => active.filter((n) => n.note.track === track).map((n) => n.note.midi);
      const right = notes(0);
      const left = notes(1);
      expect(Math.max(...left)).toBeLessThan(Math.min(...right));
      for (const hand of [right, left]) {
        expect(new Set(hand).size).toBe(hand.length);
        if (hand.length) expect(Math.max(...hand) - Math.min(...hand)).toBeLessThanOrEqual(12);
      }
    }
  });
});
