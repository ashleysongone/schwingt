// 电钢琴的输入：通过浏览器的 Web MIDI 读琴上按了哪些键。
// 琴用 USB 线接在电脑上，Chrome、Edge 支持；Safari（包括 iPad 上的）不支持。

export type MidiEvent =
  | { kind: 'on'; midi: number; velocity: number }
  | { kind: 'off'; midi: number }
  | { kind: 'pedal'; value: number }
  | { kind: 'other' }
  /** 琴每隔一会儿自动发的“我还在”和时钟，不用理会 */
  | { kind: 'noise' };

/** 看懂一条 MIDI 消息。有的琴松键时发的是“力度为 0 的按下”，一样算松开 */
export function decodeMidi(data: ArrayLike<number>): MidiEvent {
  const status = data[0] ?? 0;
  if (status >= 0xf8) return { kind: 'noise' };
  const type = status & 0xf0;
  const a = data[1] ?? 0;
  const b = data[2] ?? 0;
  if (type === 0x90 && b > 0) return { kind: 'on', midi: a, velocity: b };
  if (type === 0x80 || type === 0x90) return { kind: 'off', midi: a };
  if (type === 0xb0 && a === 64) return { kind: 'pedal', value: b };
  return { kind: 'other' };
}

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const noteName = (midi: number): string => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

/** 把一条消息写成人看得懂的一行，调试面板用 */
export function describeMidi(data: ArrayLike<number>, pitchName = noteName): string {
  const hex = Array.from(data, (v) => v.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  const e = decodeMidi(data);
  const text =
    e.kind === 'on'
      ? `按下 ${pitchName(e.midi)}，力度 ${e.velocity}`
      : e.kind === 'off'
        ? `松开 ${pitchName(e.midi)}`
        : e.kind === 'pedal'
          ? `延音踏板 ${e.value}${e.value === 0 ? '（抬起）' : e.value === 127 ? '（踩到底）' : ''}`
          : '其他消息';
  return `${hex.padEnd(9)} ${text}`;
}

export class MidiInput {
  /** 浏览器有没有 Web MIDI */
  readonly supported = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  /** 收到一条消息（时钟之类的杂音已经滤掉） */
  onMessage?: (data: Uint8Array, device: string, time: number, portId: string) => void;
  /** 设备接上或拔掉 */
  onDevices?: () => void;
  private access?: MIDIAccess;

  get connected(): boolean {
    return !!this.access;
  }

  get inputs(): MIDIInput[] {
    const out: MIDIInput[] = [];
    this.access?.inputs.forEach((input) => {
      if (input.state === 'connected') out.push(input);
    });
    return out;
  }

  get devices(): string[] {
    return this.inputs.map((input) => input.name || '没有名字的设备');
  }

  /** 以前已经点过“允许”：这时可以不打扰人，直接连上 */
  async allowedBefore(): Promise<boolean> {
    if (!this.supported || !navigator.permissions) return false;
    try {
      const status = await navigator.permissions.query({ name: 'midi' as PermissionName });
      return status.state === 'granted';
    } catch {
      return false;
    }
  }

  /** 向浏览器要 MIDI 权限并开始听。第一次会弹出询问，要在点击按钮之后调用 */
  async connect(): Promise<void> {
    if (!this.supported) throw new Error('这个浏览器不支持接电钢琴，请用电脑上的 Chrome 或 Edge');
    if (this.access) return;
    const access = await navigator.requestMIDIAccess();
    this.access = access;
    this.listen();
    access.addEventListener('statechange', () => {
      this.listen();
      this.onDevices?.();
    });
    this.onDevices?.();
  }

  /** 每个输入设备都听；新插上的设备在 statechange 里补上 */
  private listen(): void {
    this.access?.inputs.forEach((input) => {
      input.onmidimessage = (e) => {
        const data = e.data;
        if (!data || decodeMidi(data).kind === 'noise') return;
        this.onMessage?.(data, input.name || '', e.timeStamp, input.id);
      };
    });
  }
}
