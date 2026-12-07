import { describe, expect, it } from 'vitest';
import { clampBpm, Metronome } from '../src/audio/metronome';

/** 假的时钟：时间手动往前拨，记下每一下安排在什么时候 */
function setup(): { m: Metronome; clicks: [number, boolean][]; advance: (to: number) => void } {
  let now = 0;
  const clicks: [number, boolean][] = [];
  const m = new Metronome({ now: () => now, click: (when, accent) => clicks.push([Math.round(when * 1000) / 1000, accent]) });
  const advance = (to: number): void => {
    while (now < to) {
      now = Math.min(to, now + 0.02);
      m.pump();
    }
  };
  return { m, clicks, advance };
}

describe('单独的节拍器', () => {
  it('按速度均匀地响，每小节第一拍是重音', () => {
    const { m, clicks, advance } = setup();
    m.bpm = 120;
    m.perBar = 3;
    m.begin();
    advance(2.4);
    expect(clicks.map(([t]) => t)).toEqual([0.06, 0.56, 1.06, 1.56, 2.06]);
    expect(clicks.map(([, accent]) => accent)).toEqual([true, false, false, true, false]);
  });

  it('不分强弱时没有重音', () => {
    const { m, clicks, advance } = setup();
    m.bpm = 60;
    m.perBar = 0;
    m.begin();
    advance(2.5);
    expect(clicks.map(([, accent]) => accent)).toEqual([false, false, false]);
  });

  it('停了就不再响，再开始从重音起', () => {
    const { m, clicks, advance } = setup();
    m.bpm = 60;
    m.begin();
    advance(1.5);
    m.stop();
    const before = clicks.length;
    advance(4);
    expect(clicks).toHaveLength(before);
    m.begin();
    expect(clicks.at(-1)).toEqual([4.06, true]);
  });

  it('响着的时候改速度：从下一拍起按新速度走', () => {
    const { m, clicks, advance } = setup();
    m.bpm = 60;
    m.begin();
    advance(1.5);
    m.bpm = 120;
    advance(3);
    expect(clicks.map(([t]) => t)).toEqual([0.06, 1.06, 1.56, 2.06, 2.56, 3.06]);
  });

  it('走到新的一拍时通知界面', () => {
    const { m, advance } = setup();
    const seen: number[] = [];
    m.onBeat = (k) => seen.push(k);
    m.bpm = 120;
    m.perBar = 2;
    m.begin();
    advance(2);
    expect(seen).toEqual([0, 1, 0, 1]);
  });

  it('速度限制在 30–240', () => {
    expect([clampBpm(5), clampBpm(88.4), clampBpm(999), clampBpm(NaN)]).toEqual([30, 88, 240, 30]);
  });
});
