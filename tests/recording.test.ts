import { describe, expect, it } from 'vitest';
import { parseMidi } from '../src/io/midi';
import { takePath, writeTake } from '../src/io/recordings';
import { clockText, PracticeContext, RecordedEvent, Recording, replayNotes, Take, takeMidi } from '../src/model/recording';

const context: PracticeContext = {
  tempoPercent: 75, manualTracks: ['右手'], wait: false, loop: true, metronome: false,
  score: { title: '练习/一', file: 'study.xml', id: 'a', bars: [2, 5], cursorBar: 2, fifths: 0, bpm: 90 },
};

function example(events: RecordedEvent[], durationMs = 1800): Take {
  return { ...new Recording(context, '琴').snapshot(false), events, durationMs };
}

describe('单次练习记录', () => {
  it('连续踏板值、力度为零的松键、时钟过滤、时间顺序和独立草稿', () => {
    const r = new Recording(context, '琴');
    const now = performance.now();
    r.receive(new Uint8Array([0xf8]), now);
    r.receive(new Uint8Array([0x91, 64, 45]), now + 45);
    r.receive(new Uint8Array([0xb1, 64, 37]), now + 100);
    const draft = r.snapshot();
    r.receive(new Uint8Array([0xb1, 64, 112]), now + 110);
    r.receive(new Uint8Array([0x91, 64, 0]), now + 150);
    r.receive(new Uint8Array([0xb1, 64, 0]), now + 149);
    const t = r.snapshot(false);
    expect(draft.interrupted).toBe(true);
    expect(draft.events.length).toBe(2);
    expect(t.noteCount).toBe(1);
    expect(t.events.map((x) => x[3])).toEqual([45, 37, 112, 0, 0]);
    expect(t.events[3][0] - t.events[0][0]).toBe(105);
    expect(t.events.at(-1)?.[0]).toBe(t.events[3][0]);
    expect(t.durationMs).toBeGreaterThanOrEqual(t.events[3][0]);
    expect(clockText(3_721_010)).toBe('62:01');
  });

  it('同一音高按通道分开，踏板下仍保留手指离键时间和再次按键', () => {
    const take = example([
      [10, 144, 64, 71], [10, 145, 64, 82], [40, 176, 64, 64], [72, 176, 64, 125],
      [120, 128, 64, 31], [140, 145, 64, 0], [160, 144, 64, 35], [194, 128, 64, 45], [300, 176, 64, 42],
    ]);
    expect(replayNotes(take).map((n) => [n.start, n.release, n.end, n.velocity])).toEqual([
      [10, 120, 300, 71], [10, 140, 140, 82], [160, 194, 300, 35],
    ]);
  });

  it('导出的单轨 MIDI 重新读取，时间精确到毫秒，长停顿、未松开的键和踏板安全结束', () => {
    const take = example([
      [0, 144, 60, 50], [15, 176, 64, 83], [220, 144, 60, 0],
      [91327, 145, 67, 120], [91327, 145, 70, 44],
    ], 92003);
    const file = parseMidi(takeMidi(take).buffer);
    expect(file.notes.map((n) => [n.tick, n.midi, n.velocity, n.dur, n.channel])).toEqual([
      [0, 60, 50, 220, 0], [91327, 67, 120, 676, 1], [91327, 70, 44, 676, 1],
    ]);
    expect(file.pedals).toEqual([{ tick: 15, down: true }, { tick: 92003, down: false }]);
    expect(60000 / file.tempos[0].bpm / file.ppq).toBeCloseTo(1, 8);
    expect(take.events).toHaveLength(5);
  });

  it('文件名按本地时间排列，同一毫秒不重名，标题不能改变保存路径', () => {
    const t = example([]);
    t.localTime = '2026-01-02T09:01:05.003';
    const [day, name, base] = takePath(t);
    expect([day, name]).toEqual(['2026-01-02', '练习_一']);
    expect(base).toMatch(/^09-01-05-003_第2-5小节_/);
    expect(takePath({ ...t, id: crypto.randomUUID() })[2]).not.toBe(base);
    for (const title of ['..', 'CON', 'COM3.mid', 'x/../data', 'a:b?*']) {
      const safe = takePath({ ...t, score: { ...t.score!, title } })[1];
      expect(safe).not.toMatch(/^\.\.$|^CON$|^COM3\.|[/:?*]/);
    }
  });

  it('同名写入两种格式，修改标记后文件路径不变', async () => {
    const t = example([[31, 144, 60, 42], [390, 128, 60, 62]]);
    const files = new Map<string, unknown>();
    const dir = {
      getDirectoryHandle: async () => dir,
      getFileHandle: async (name: string) => ({
        createWritable: async () => ({ write: (data: unknown) => files.set(name, data), close: async () => {} }),
      }),
    } as unknown as FileSystemDirectoryHandle;
    await writeTake(dir, t);
    t.favorite = true;
    await writeTake(dir, t);
    const base = takePath(t)[2];
    expect(files.size).toBe(2);
    expect(JSON.parse(String(files.get(base + '.json')))).toMatchObject({ ...t, midiFile: base + '.mid' });
    expect(files.get(base + '.mid')).toEqual(takeMidi(t));
  });
});
