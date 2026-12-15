import { beatMap, BeatCell, Span } from '../model/beatMap';
import { splitPoint, Timeline } from '../model/timeline';
import { showLabels } from './jianpu';

const el = (id: string) => document.getElementById(id)!;

function mark(button: HTMLElement, active: boolean): void {
  button.classList.toggle('on', active);
  button.setAttribute('aria-pressed', String(active));
}

function node(className: string, text = ''): HTMLElement {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

/** 每个纵列是数拍、各手的按键和落键提示，整列都可点击。 */
export class BeatMapView {
  private readonly start = el('map-start') as HTMLSelectElement;
  private readonly scroll = el('map-scroll');
  private readonly bars = el('map-bars');
  private readonly columns: { beat: number; button: HTMLButtonElement }[] = [];
  private current?: HTMLButtonElement;
  private moveSpan: Span = 1;
  private lastScore?: Timeline['score'];

  constructor(
    change: (start: number, span: Span, resize: boolean) => void,
    private readonly seek: (beat: number) => void,
  ) {
    const jump = (delta: number) => change(Number(this.start.value) + delta, this.moveSpan, false);
    el('map-prev').onclick = () => jump(-1);
    el('map-next').onclick = () => jump(1);
    this.start.onchange = () => {
      jump(0);
      this.start.blur();
    };
    for (const button of el('map-span').querySelectorAll('button')) {
      button.onclick = () => {
        const id = button.dataset.span;
        const next = id === 'first' || id === 'second' || id === 'all' ? id : Number(id) as Span;
        change(Number(this.start.value), next, true);
      };
    }
  }

  render(tl: Timeline, original: string, span: Span): void {
    const region = tl.region!;
    const length = region.to - region.from + 1;
    this.moveSpan = span === 'all' ? (length === 2 || length === 4 ? length : 1) : span;
    const measures = tl.score.measures;
    if (this.lastScore !== tl.score) {
      this.lastScore = tl.score;
      this.start.replaceChildren(...measures.map((m) => {
        const section = m.section ? ' · ' + m.section : '';
        return new Option(`第 ${m.number} 小节` + section, String(m.index));
      }));
    }
    this.start.value = String(region.from);
    (el('map-prev') as HTMLButtonElement).disabled = region.from === 0;
    (el('map-next') as HTMLButtonElement).disabled = region.from === measures.length - 1;
    const cut = splitPoint(measures[region.from]);
    for (const button of el('map-span').querySelectorAll('button')) {
      const id = button.dataset.span;
      if (id === 'all') button.textContent = '整段 ' + original;
      if (id === 'first' || id === 'second') {
        button.disabled = !cut;
        const four = measures[region.from].beats === 4 && cut !== undefined;
        button.textContent = id === 'first' ? (four ? '前两拍' : '前半') : (four ? '后两拍' : '后半');
      }
      mark(button, id === String(span));
    }
    this.columns.length = 0;
    this.current = undefined;
    const content = document.createDocumentFragment();
    const tracks = tl.score.tracks.map((t) => t.name);
    for (const bar of beatMap(tl)) {
      const row = document.createElement('div');
      row.className = 'map-bar';
      const all = bar.beats.flat();
      const heights = tracks.map((_, t) => {
        const notes = Math.max(1, ...all.map((c) => c.hands[t].length));
        return `max(var(--lane-min), calc(var(--note-step) * ${notes} + 10px))`;
      });
      row.style.setProperty('--lanes', heights.join(' '));
      // 两拍一组，三拍子的一小节放一起。小屏能把一小节分成上下两行。
      const group = bar.beats.length === 3 ? 3 : 2;
      for (let i = 0; i < bar.beats.length; i += group) {
        const cells = bar.beats.slice(i, i + group).flat();
        const block = document.createElement('div');
        block.className = 'map-block';
        const label = '第' + measures[bar.measure].number;
        const side = node('map-lane map-side');
        side.append(node('map-number', label));
        tracks.forEach((name, t) => side.append(node('map-track t' + t, name)));
        side.append(node('map-number', '落键'));
        block.append(side);
        const sum = cells.reduce((n, c) => n + c.duration, 0);
        block.style.flexGrow = String(sum);
        block.style.flexBasis = 62 + cells.length * 34 + 'px';
        for (const cell of cells) block.append(this.column(cell, label));
        row.append(block);
      }
      content.append(row);
    }
    this.bars.replaceChildren(content);
    this.scroll.scrollTop = 0;
  }

  private column(cell: BeatCell, label: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = 'map-lane map-cell' + (cell.strong ? ' strong' : '');
    btn.style.flexGrow = String(cell.duration);
    btn.append(node('map-count', cell.count));
    for (const [t, notes] of cell.hands.entries()) {
      const attack = notes.some((n) => n !== '—' && n !== '0');
      const lane = node('map-notes t' + t + (attack ? ' attack' : notes[0] === '0' ? ' rest' : ''));
      for (const n of notes) {
        const pitch = node(n === '—' ? 'map-hold' : 'map-pitch');
        showLabels(pitch, [n]);
        lane.append(pitch);
      }
      btn.append(lane);
    }
    btn.append(node('map-press' + (cell.press === '合' ? ' both' : ''), cell.press));
    btn.title = label + '小节 · ' + cell.count + ' · 点这里定位';
    btn.dataset.beat = String(cell.beat);
    btn.onclick = () => this.seek(cell.beat);
    this.columns.push({ beat: cell.beat, button: btn });
    return btn;
  }

  place(beat: number): void {
    if (!this.columns.length) return;
    let lo = 0;
    let hi = this.columns.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.columns[mid].beat <= beat + 1e-6) lo = mid;
      else hi = mid;
    }
    const btn = this.columns[lo].button;
    if (btn === this.current) return;
    this.current?.classList.remove('current');
    this.current = btn;
    btn.classList.add('current');
    this.revealCurrent();
  }

  revealCurrent(): void {
    if (!this.current) return;
    const rect = this.current.getBoundingClientRect();
    const viewport = this.scroll.getBoundingClientRect();
    if (rect.top < viewport.top || rect.bottom > viewport.bottom) {
      this.scroll.scrollTop += rect.top - viewport.top - 10;
    }
  }
}
