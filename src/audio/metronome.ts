/**
 * 单独的节拍器：不播放曲子，只按设定的速度打拍子。
 * 时间和发声都由外面给（clock），这里只管算哪一下该在什么时候响，方便测试。
 */

export interface MetronomeClock {
  /** 现在的时间，秒 */
  now(): number;
  /** 在 when 这个时刻响一下，accent 是每小节的第一拍 */
  click(when: number, accent: boolean): void;
}

export const BPM_MIN = 30;
export const BPM_MAX = 240;
export const clampBpm = (bpm: number): number => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(bpm) || BPM_MIN));

/** 提前这么久把声音安排好，定时器晚一点也不会漏拍 */
const AHEAD = 0.12;
const TICK_MS = 25;

export class Metronome {
  /** 每小节几拍；0 表示不分强弱 */
  perBar = 4;
  /** 走到新的一拍时调用（界面上亮灯用），k 是这一拍在小节里的序号 */
  onBeat?: (k: number) => void;

  private _bpm = 80;
  private _running = false;
  private start = 0;
  /** 下一个要安排的拍子 */
  private next = 0;
  /** 已经通知过界面的最后一拍 */
  private shown = -1;
  private timer: number | undefined;

  constructor(private readonly clock: MetronomeClock) {}

  get running(): boolean {
    return this._running;
  }

  get bpm(): number {
    return this._bpm;
  }

  /** 改速度：正在响的话从下一拍起按新速度走，不会突然抢拍 */
  set bpm(value: number) {
    const bpm = clampBpm(value);
    if (bpm === this._bpm) return;
    if (this._running) {
      // 已经安排出去的那一拍照旧，它之后的间隔用新速度
      const lastAt = this.start + (this.next - 1) * (60 / this._bpm);
      this.start = lastAt - (this.next - 1) * (60 / bpm);
    }
    this._bpm = bpm;
  }

  begin(): void {
    if (this._running) return;
    this._running = true;
    this.start = this.clock.now() + 0.06;
    this.next = 0;
    this.shown = -1;
    this.pump();
    if (typeof window !== 'undefined') this.timer = window.setInterval(() => this.pump(), TICK_MS);
  }

  stop(): void {
    if (!this._running) return;
    this._running = false;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
  }

  /** 把马上要到的拍子安排出去。定时器会反复调用，测试里可以手动调 */
  pump(): void {
    if (!this._running) return;
    const interval = 60 / this._bpm;
    const now = this.clock.now();
    while (this.start + this.next * interval < now + AHEAD) {
      const k = this.perBar > 0 ? this.next % this.perBar : -1;
      this.clock.click(this.start + this.next * interval, k === 0);
      this.next++;
    }
    const current = Math.floor((now - this.start) / interval);
    if (current >= 0 && current !== this.shown) {
      this.shown = current;
      this.onBeat?.(this.perBar > 0 ? current % this.perBar : 0);
    }
  }
}
