import type { Timeline } from './timeline';

const EPS = 1e-6;

/** 等待模式里要我弹的一步：这一刻我的手要按下的那些键 */
export interface WaitStep {
  /** 在演奏时间线上的位置，单位是四分音符 */
  beat: number;
  /** 小节序号 */
  measure: number;
  /** 要按下的键（MIDI 音高），从低到高，不重复 */
  keys: number[];
}

/**
 * 把时间线切成一步一步：每个有“我的手”起音的时刻是一步。
 * 只有电脑那只手起音的时刻不算，装饰音不算（不要求弹）。
 * @param mine 由我来弹的谱表
 */
export function waitSteps(tl: Timeline, mine: ReadonlySet<number>): WaitStep[] {
  const byBeat = new Map<number, Set<number>>();
  for (const n of tl.notes) {
    if (n.note.grace || !mine.has(n.note.track)) continue;
    const beat = Math.round(n.start * 1e6) / 1e6;
    let keys = byBeat.get(beat);
    if (!keys) byBeat.set(beat, (keys = new Set()));
    keys.add(n.note.midi);
  }
  return [...byBeat]
    .sort((a, b) => a[0] - b[0])
    .map(([beat, keys]) => ({ beat, measure: tl.locate(beat).measure, keys: [...keys].sort((a, b) => a - b) }));
}

export interface PressResult {
  /** hit：这一步要的键；wrong：不是这一步要的键；idle：已经弹完了，没有在等的键 */
  kind: 'hit' | 'wrong' | 'idle';
  /** 这一下把这一步的键按齐了：刚完成的那一步 */
  done?: WaitStep;
}

/**
 * 等待模式的一轮练习：记着现在等的是哪一步、这一步已经按住了哪些键、错了多少。
 * 和弦要同时按住才算（先按下的键松开了就不算），但不要求同时落下；多按的键算错音，不会把已经按对的清掉。
 */
export class WaitSession {
  /** 现在等的是第几步；等于 steps.length 表示弹完了 */
  index = 0;
  /** 上一次对齐时光标在哪里。光标被挪走以后，用它判断要不要重新对齐 */
  from = 0;
  /** 弹对了多少步 */
  completed = 0;
  /** 错音一共多少个 */
  wrong = 0;
  /** 每小节的错音数：小节序号 -> 个数 */
  readonly wrongByMeasure = new Map<number, number>();
  private readonly held = new Set<number>();

  constructor(readonly steps: WaitStep[]) {}

  /** 现在等的那一步；弹完了返回 undefined */
  get target(): WaitStep | undefined {
    return this.steps[this.index];
  }

  /** 这一步里还没按住的键 */
  get missing(): number[] {
    return (this.target?.keys ?? []).filter((k) => !this.held.has(k));
  }

  /** 光标到了 beat：从这里（含）往后的第一步开始等 */
  seek(beat: number): void {
    let i = this.steps.findIndex((s) => s.beat >= beat - EPS);
    if (i < 0) i = this.steps.length;
    this.index = i;
    this.from = beat;
    this.held.clear();
  }

  press(midi: number): PressResult {
    const step = this.target;
    if (!step) return { kind: 'idle' };
    if (!step.keys.includes(midi)) {
      this.wrong++;
      this.wrongByMeasure.set(step.measure, (this.wrongByMeasure.get(step.measure) ?? 0) + 1);
      return { kind: 'wrong' };
    }
    this.held.add(midi);
    if (step.keys.some((k) => !this.held.has(k))) return { kind: 'hit' };
    this.completed++;
    this.index++;
    this.held.clear();
    this.from = this.target?.beat ?? step.beat;
    return { kind: 'hit', done: step };
  }

  release(midi: number): void {
    this.held.delete(midi);
  }

  resetStats(): void {
    this.completed = 0;
    this.wrong = 0;
    this.wrongByMeasure.clear();
  }

  /** 错得最多的几个小节，从多到少 */
  worst(limit: number): { measure: number; count: number }[] {
    return [...this.wrongByMeasure]
      .map(([measure, count]) => ({ measure, count }))
      .sort((a, b) => b.count - a.count || a.measure - b.measure)
      .slice(0, limit);
  }
}
