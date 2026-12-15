/** 练琴时保留原始 MIDI，不用跟谱的进度代替实际演奏时间。 */
export type RecordedEvent = [elapsedMs: number, status: number, keyOrControl: number, value: number];

export interface PracticeContext {
  score?: {
    id: string;
    title: string;
    file: string;
    sha256?: string;
    /** 选段按谱子从 1 开始数，含两端。没有选段不代表弹了整首。 */
    bars?: [number, number];
    half?: 'first' | 'second';
    section?: string;
    cursorBar: number;
    fifths: number;
    bpm: number;
  };
  tempoPercent: number;
  manualTracks: string[];
  wait: boolean;
  loop: boolean;
  metronome: boolean;
  soloBpm?: number;
}

export interface Take extends PracticeContext {
  version: 1;
  id: string;
  startedAt: string;
  /** 记录当时的本地日期和时间，换时区后仍写回原位置。 */
  localTime: string;
  device: string;
  durationMs: number;
  noteCount: number;
  events: RecordedEvent[];
  interrupted: boolean;
  favorite: boolean;
  mark: '' | '待复盘' | '新弹法';
}

export function localTime(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 23);
}

export function clockText(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

export function rangeText(take: Take): string {
  const range = take.score?.bars;
  if (!range) return take.score ? '未选段' : '自由练习';
  const [a, b] = range;
  const half = take.score?.half;
  return [take.score?.section, `第 ${a === b ? a : a + '–' + b} 小节`, half && (half === 'first' ? '前半' : '后半')].filter(Boolean).join(' · ');
}

export class Recording {
  readonly take: Take;
  private readonly start = performance.now();

  constructor(context: PracticeContext, device: string) {
    const date = new Date();
    this.take = {
      ...context, version: 1, id: crypto.randomUUID(), startedAt: date.toISOString(), localTime: localTime(date),
      device, durationMs: 0, noteCount: 0, events: [], interrupted: true, favorite: false, mark: '',
    };
  }

  elapsed(now = performance.now()): number {
    return Math.max(this.take.events.at(-1)?.[0] ?? 0, Math.round(now - this.start));
  }

  /** 使用 MIDI 消息到达浏览器的时间，排版等主线程工作不改变音符间隔。 */
  receive(data: Uint8Array, time: number): void {
    const [status, key, value] = data;
    const kind = status & 0xf0;
    if (data.length !== 3 || (kind !== 0x80 && kind !== 0x90 && kind !== 0xb0)) return;
    if (kind === 0x90 && value > 0) this.take.noteCount++;
    this.take.events.push([this.elapsed(time), status, key, value]);
  }

  snapshot(interrupted = true): Take {
    return { ...this.take, durationMs: this.elapsed(), interrupted, events: this.take.events.slice() };
  }
}

export interface PlayedNote {
  key: number;
  velocity: number;
  start: number;
  /** 实际松键和踏板放开是两个时刻。 */
  release: number;
  end: number;
}

/** 按通道处理延音。异常结束时，在记录末尾收住还没松开的音。 */
export function replayNotes(take: Take): PlayedNote[] {
  const notes: PlayedNote[] = [];
  const held = new Map<number, PlayedNote[]>();
  const sustained = new Map<number, PlayedNote[]>();
  for (const [t, status, key, value] of take.events) {
    const kind = status & 0xf0;
    const ch = status & 15;
    const id = ch * 128 + key;
    if (kind === 0x90 && value) {
      const note = { key, velocity: value, start: t, release: take.durationMs, end: take.durationMs };
      notes.push(note);
      const list = held.get(id) ?? [];
      list.push(note);
      held.set(id, list);
    } else if (kind === 0x80 || kind === 0x90) {
      const note = held.get(id)?.shift();
      if (!note) continue;
      note.release = t;
      const pedal = sustained.get(ch);
      if (pedal) pedal.push(note);
      else note.end = t;
    } else if (kind === 0xb0 && key === 64) {
      if (value >= 64) {
        if (!sustained.has(ch)) sustained.set(ch, []);
      } else {
        for (const note of sustained.get(ch) ?? []) note.end = t;
        sustained.delete(ch);
      }
    }
  }
  return notes;
}

/** 单轨标准 MIDI。每 tick 恰好 1 毫秒，不量化，不改动真实力度和踏板值。 */
export function takeMidi(take: Take): Uint8Array<ArrayBuffer> {
  const bpm = take.soloBpm ?? (take.score ? take.score.bpm * take.tempoPercent / 100 : 100);
  const ppq = Math.round(60000 / Math.max(10, Math.min(600, bpm)));
  const us = ppq * 1000;
  const track = [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255];
  let last = 0;
  function write(t: number, ...data: number[]): void {
    let delta = t - last;
    const bytes = [delta & 127];
    while ((delta >>>= 7)) bytes.unshift(128 | (delta & 127));
    track.push(...bytes, ...data);
    last = t;
  }
  const active = new Map<number, number>();
  const pedals = new Set<number>();
  for (const [time, status, key, value] of take.events) {
    write(time, status, key, value);
    const id = (status & 15) * 128 + key;
    if ((status & 0xf0) === 0xb0) {
      if (key >= 64 && key <= 67) {
        if (value) pedals.add(id);
        else pedals.delete(id);
      }
    } else {
      const isOn = (status & 0xf0) === 0x90 && value > 0;
      active.set(id, Math.max(0, (active.get(id) ?? 0) + (isOn ? 1 : -1)));
    }
  }
  // 只在导出副本里补松键，原始数据始终保留真实的手指动作。
  for (const [id, count] of active) {
    for (let i = 0; i < count; i++) write(take.durationMs, 0x80 | (id >> 7), id & 127, 0);
  }
  for (const id of pedals) write(take.durationMs, 0xb0 | (id >> 7), id & 127, 0);
  write(take.durationMs, 0xff, 0x2f, 0);
  const file = new Uint8Array(22 + track.length);
  file.set([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, ppq >> 8, ppq & 255, 77, 84, 114, 107]);
  new DataView(file.buffer).setUint32(18, track.length);
  file.set(track, 22);
  return file;
}
