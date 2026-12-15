import { PlayedNote, replayNotes, Take } from '../model/recording';
import { Piano } from './piano';

/** 按真实演奏时间回听。和谱面播放器分开，不受变速、选段或静音设置影响。 */
export class Replay {
  private timer?: number;
  private generation = 0;
  private notes: PlayedNote[] = [];
  private next = 0;
  private origin = 0;
  private duration = 0;
  private update?: (ms: number, keys: number[]) => void;

  constructor(private readonly piano: Piano) {}

  stop(): void {
    this.generation++;
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
      this.piano.stopAll();
    }
    this.notes = [];
    this.update = undefined;
  }

  async play(take: Take, update: (ms: number, keys: number[]) => void): Promise<void> {
    this.stop();
    const generation = this.generation;
    await this.piano.resume();
    if (generation !== this.generation) return;
    this.notes = replayNotes(take);
    this.duration = take.durationMs;
    this.update = update;
    this.timer = window.setInterval(() => this.tick(), 25);
    this.seek(this.notes[0]?.start ?? 0);
  }

  seek(ms: number): void {
    if (this.timer === undefined) return;
    this.piano.stopAll();
    this.origin = this.piano.ctx.currentTime + 0.04 - ms / 1000;
    this.next = 0;
    while (this.next < this.notes.length && this.notes[this.next].start < ms) this.next++;
    this.tick();
  }

  private tick(): void {
    const now = Math.max(0, (this.piano.ctx.currentTime - this.origin) * 1000);
    while (this.next < this.notes.length && this.notes[this.next].start <= now + 180) {
      const n = this.notes[this.next++];
      this.piano.play(n.key, this.origin + n.start / 1000, (n.end - n.start) / 1000, n.velocity / 127);
    }
    const keys = this.notes.filter((n) => n.start <= now && n.release > now).map((n) => n.key);
    this.update?.(Math.min(this.duration, now), keys);
    if (now >= this.duration) this.stop();
  }
}
