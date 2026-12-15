import { labelFor } from './solfege';
import { clickLength, Region, splitPoint, Timeline, TimedNote } from './timeline';
import type { Measure } from './types';

const EPS = 1e-6;
const COUNTS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

export type Span = 'first' | 'second' | 1 | 2 | 4 | 'all';

/** 切换长度时按原选段分组，手动指定起点时则从指定小节开始。 */
export function practiceRegion(base: Region, start: number, span: Span, measures: Measure[], resize = false): Region {
  if (span === 'all') return { from: base.from, to: base.to };
  // 第 6–9 小节中单练完第 7 小节，切换两小节就从第 6 小节合起来练。
  if (resize && typeof span === 'number' && start >= base.from && start <= base.to) {
    start -= (start - base.from) % span;
  }
  const last = measures.length - 1;
  const from = Math.max(0, Math.min(last, start));
  if (typeof span === 'string') {
    return { from, to: from, half: splitPoint(measures[from]) ? span : undefined };
  }
  return { from, to: Math.min(last, from + span - 1) };
}

export interface BeatCell {
  beat: number;
  duration: number;
  count: string;
  strong: boolean;
  /** 每只手从高到低。— 是手指按住，0 是休止。 */
  hands: string[][];
  press: string;
}

export interface BeatBar {
  measure: number;
  beats: BeatCell[][];
}

function pressName(tracks: number[]): string {
  if (!tracks.length) return '·';
  if (tracks.length > 1) return '合';
  return ['右', '左'][tracks[0]] ?? String(tracks[0] + 1);
}

/** 从段落中间起练时，找回前一小节或前半拍延续过来的音，只标按住，不把它算作重新落键。 */
function carriedNotes(tl: Timeline): TimedNote[] {
  const first = tl.segments[0].measure;
  const startOf = [0];
  for (let m = 0; m < first; m++) startOf.push(startOf[m] + tl.score.measures[m].duration);
  const origin = startOf[first] + tl.startOffset;
  const carried: TimedNote[] = [];
  for (const note of tl.score.notes) {
    if (note.measure > first || note.grace) continue;
    const start = startOf[note.measure] + note.start - origin;
    const end = start + note.dur;
    if (start < -EPS && end > EPS) carried.push({ note, start, end, soundEnd: end });
  }
  return carried;
}

/** 普通拍默认分四格，复拍子分三格。三连音、密集的音型按实际起音细分。 */
function divisions(start: number, len: number, onsets: number[], compound: boolean): number[] {
  const ratios = onsets.map((t) => (t - start) / len);
  const sizes = compound ? [3, 6, 12] : [4, 3, 6, 8, 12, 16];
  const size = sizes.find((n) => ratios.every((r) => Math.abs(n * r - Math.round(n * r)) < EPS * n));
  const n = size ?? sizes[0];
  const grid = Array.from({ length: n }, (_, i) => start + len * i / n);
  if (!size) {
    for (const t of onsets) if (!grid.some((v) => Math.abs(v - t) < EPS)) grid.push(t);
    grid.sort((a, b) => a - b);
  }
  return grid;
}

/** 合拍图、光标、等我弹和声音都用同一条选段时间线。踏板的尾音不影响手指提示。 */
export function beatMap(tl: Timeline): BeatBar[] {
  if (!tl.segments.length) return [];
  let active = carriedNotes(tl);
  let next = 0;
  return tl.segments.map((seg) => {
    const m = tl.score.measures[seg.measure];
    const length = clickLength(m);
    const compound = m.beatType === 8 && m.beats >= 6 && m.beats % 3 === 0;
    const offset = tl.startOffset + (m.implicit ? Math.max(0, m.nominal - m.duration) : 0);
    const origin = seg.start - offset;
    const end = seg.start + seg.dur;
    const beats: BeatCell[][] = [];
    for (let i = Math.floor((offset + EPS) / length); origin + i * length < end - EPS; i++) {
      const start = origin + i * length;
      const limit = Math.min(end, start + length);
      const onsets: number[] = [];
      for (let k = next; k < tl.notes.length && tl.notes[k].start < limit - EPS; k++) {
        if (!tl.notes[k].note.grace) onsets.push(tl.notes[k].start);
      }
      const slots = divisions(start, length, onsets, compound);
      const cells: BeatCell[] = [];
      for (const [j, slot] of slots.entries()) {
        const beat = Math.max(seg.start, slot);
        const until = Math.min(limit, slots[j + 1] ?? limit);
        if (until - beat < EPS) continue;
        while (next < tl.notes.length && tl.notes[next].start <= beat + EPS) {
          const n = tl.notes[next++];
          if (!n.note.grace) active.push(n);
        }
        active = active.filter((n) => n.end > beat + EPS);
        const attacks: number[] = [];
        const hands = tl.score.tracks.map(({ index }) => {
          const keys = active.filter((n) => n.note.track === index).sort((a, b) => b.note.midi - a.note.midi);
          if (!keys.length) return ['0'];
          if (!keys.some((n) => n.start >= beat - EPS)) return ['—'];
          attacks.push(index);
          return keys.map(({ note, start }) => start < beat - EPS ? '—' :
            labelFor(note.step, note.alter, m.fifths, 'number', note.octave));
        });
        const strong = j === 0 && slot >= seg.start - EPS;
        const count = strong ? COUNTS[i] ?? String(i + 1) : slots.length === 4 ? ['', '哒', '和', '啊'][j] : '·';
        cells.push({ beat, duration: until - beat, count, strong, hands, press: pressName(attacks) });
      }
      if (cells.length) beats.push(cells);
    }
    return { measure: seg.measure, beats };
  });
}
