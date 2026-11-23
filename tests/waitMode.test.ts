import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeMidi, describeMidi } from '../src/io/midiInput';
import { parseMusicXml } from '../src/model/musicxml';
import { Timeline } from '../src/model/timeline';
import { WaitSession, waitSteps } from '../src/model/waitMode';

const xml = readFileSync(resolve(__dirname, '../public/scores/fanfangxiang-de-zhong-custom.musicxml'), 'utf8');
const score = parseMusicXml(xml);
const RIGHT = new Set([0]);
const LEFT = new Set([1]);
const BOTH = new Set([0, 1]);

describe('等待模式', () => {
  const timeline = new Timeline(score);

  it('一步是“我的手”起音的一个时刻：只练右手时，左手单独起音的时刻不算', () => {
    const right = waitSteps(timeline, RIGHT);
    const left = waitSteps(timeline, LEFT);
    const both = waitSteps(timeline, BOTH);
    // 第一小节右手是休止，右手的第一步在第二小节：la
    expect(right[0]).toEqual({ beat: 4, measure: 1, keys: [81] });
    // 左手的钟摆从第一拍开始，一拍一个音
    expect(left.slice(0, 4).map((s) => [s.beat, s.keys])).toEqual([
      [0, [45]],
      [1, [52]],
      [2, [45]],
      [3, [52]],
    ]);
    expect(both.length).toBe(timeline.steps.length);
    expect(both.length).toBeLessThan(right.length + left.length);
    // 两只手同时起音时，两只手的键合成一步
    const together = both.find((s) => s.beat === 4)!;
    expect(together.keys).toEqual([41, 81]);
    // 连线延续过来的音不用再按：每一步里的键都是新按下的
    expect(waitSteps(timeline, new Set())).toEqual([]);
  });

  it('按对了才往下走，按错了记一个错音、不往下走', () => {
    const session = new WaitSession(waitSteps(timeline, RIGHT));
    session.seek(0);
    expect(session.target?.keys).toEqual([81]);
    expect(session.press(60)).toEqual({ kind: 'wrong' });
    expect(session.index).toBe(0);
    const hit = session.press(81);
    expect(hit.kind).toBe('hit');
    expect(hit.done?.beat).toBe(4);
    expect(session.index).toBe(1);
    expect(session.target?.keys).toEqual([79]);
    expect([session.completed, session.wrong]).toEqual([1, 1]);
    expect(session.worst(3)).toEqual([{ measure: 1, count: 1 }]);
  });

  it('和弦要几个键一起按住，先后落下没关系；先按的松开了要重新按', () => {
    const steps = waitSteps(timeline, RIGHT);
    const session = new WaitSession(steps);
    // 副歌第一拍：do mi la 三个音
    const at = steps.findIndex((s) => s.measure === 21);
    expect(steps[at].keys).toEqual([72, 76, 81]);
    session.seek(steps[at].beat);
    expect(session.press(72).done).toBeUndefined();
    expect(session.press(76).done).toBeUndefined();
    expect(session.missing).toEqual([81]);
    session.release(72);
    expect(session.missing).toEqual([72, 81]);
    expect(session.press(81).done).toBeUndefined();
    expect(session.press(72).done).toBe(steps[at]);
    expect(session.index).toBe(at + 1);
    expect(session.wrong).toBe(0);
  });

  it('同一个键连着弹两次，要按两下', () => {
    const steps = waitSteps(timeline, RIGHT);
    const session = new WaitSession(steps);
    // 主歌里连着的两个 mi
    const at = steps.findIndex((s, i) => s.keys.length === 1 && steps[i + 1]?.keys.length === 1 && s.keys[0] === 76 && steps[i + 1].keys[0] === 76);
    session.seek(steps[at].beat);
    expect(session.press(76).done).toBe(steps[at]);
    // 手还没抬起来：下一步的 mi 还没按
    expect(session.missing).toEqual([76]);
    session.release(76);
    expect(session.press(76).done).toBe(steps[at + 1]);
  });

  it('光标挪到哪里就从哪里往后的第一步开始等；弹完最后一步之后没有在等的键', () => {
    const steps = waitSteps(timeline, RIGHT);
    const session = new WaitSession(steps);
    session.seek(4.25);
    expect(session.target).toBe(steps[1]);
    session.seek(steps[steps.length - 1].beat);
    for (const key of steps[steps.length - 1].keys) session.press(key);
    expect(session.target).toBeUndefined();
    expect(session.press(60)).toEqual({ kind: 'idle' });
    expect(session.wrong).toBe(0);
    session.seek(0);
    expect(session.target).toBe(steps[0]);
  });

  it('选段之后只等这一段里的音', () => {
    const part = new Timeline(score, { from: 21, to: 22 });
    const steps = waitSteps(part, RIGHT);
    expect(steps[0]).toEqual({ beat: 0, measure: 21, keys: [72, 76, 81] });
    expect(new Set(steps.map((s) => s.measure))).toEqual(new Set([21, 22]));
  });
});

describe('MIDI 消息', () => {
  it('按下、松开、踏板；力度为 0 的按下算松开；时钟之类的不理', () => {
    expect(decodeMidi([0x90, 60, 100])).toEqual({ kind: 'on', midi: 60, velocity: 100 });
    expect(decodeMidi([0x93, 60, 100])).toEqual({ kind: 'on', midi: 60, velocity: 100 });
    expect(decodeMidi([0x80, 60, 64])).toEqual({ kind: 'off', midi: 60 });
    expect(decodeMidi([0x90, 60, 0])).toEqual({ kind: 'off', midi: 60 });
    expect(decodeMidi([0xb0, 64, 127])).toEqual({ kind: 'pedal', value: 127 });
    expect(decodeMidi([0xb0, 7, 100])).toEqual({ kind: 'other' });
    expect(decodeMidi([0xfe])).toEqual({ kind: 'noise' });
    expect(decodeMidi([0xf8])).toEqual({ kind: 'noise' });
  });

  it('调试面板里写成看得懂的一行', () => {
    expect(describeMidi([0x90, 60, 100])).toBe('90 3C 64  按下 C4，力度 100');
    expect(describeMidi([0x80, 61, 0])).toBe('80 3D 00  松开 C♯4');
    expect(describeMidi([0xb0, 64, 0])).toBe('B0 40 00  延音踏板 0（抬起）');
  });
});
