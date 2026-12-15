import { Piano } from '../audio/piano';
import { Replay } from '../audio/replay';
import { MidiInput } from '../io/midiInput';
import { downloadTake, HistoryEntry, keepOnExit, TakeStore, writeTake } from '../io/recordings';
import { spell } from '../model/fromMidi';
import { clockText, PracticeContext, rangeText, Recording, Take } from '../model/recording';
import { labelFor } from '../model/solfege';
import { showLabels } from './jianpu';

interface Options {
  midi: MidiInput;
  piano: Piano;
  context: () => PracticeContext;
  beforeRecord: () => void;
  beforeReplay: () => void;
  clearHint: () => void;
  hint: (message: string, options?: { error?: boolean; duration?: number }) => void;
}

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cancelled = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

function button(text: string, action: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'toggle';
  b.textContent = text;
  b.addEventListener('click', action);
  return b;
}

export class Practice {
  private readonly store = new TakeStore();
  private readonly replay: Replay;
  private readonly record = el<HTMLButtonElement>('btn-record');
  private readonly history = el<HTMLDialogElement>('history');
  private readonly historyBtn = el<HTMLButtonElement>('btn-history');
  private readonly stars = el<HTMLInputElement>('history-stars');
  private readonly folderBtn = el<HTMLButtonElement>('btn-folder');
  private readonly time = el('record-time');
  private readonly label = el('record-label');
  private recording?: Recording;
  private finishing?: Take;
  private port?: string;
  private timer?: number;
  private checkpoint = 0;
  private busy = false;
  private stopReplay?: () => void;
  private entries: HistoryEntry[] = [];

  constructor(private readonly opts: Options) {
    this.replay = new Replay(opts.piano);
    this.record.onclick = () => void this.toggle();
    this.historyBtn.onclick = () => void this.showHistory();
    el('btn-history-close').onclick = () => this.history.close();
    this.history.onclose = () => {
      this.stopReplay?.();
      this.entries = [];
      el('history-list').replaceChildren();
    };
    this.stars.onchange = () => this.renderList();
    this.folderBtn.hidden = !this.store.supportsFolder;
    this.folderBtn.onclick = () => void this.changeFolder();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.backup();
    });
    window.addEventListener('pagehide', () => {
      const take = this.recording?.snapshot() ?? this.finishing;
      if (take) keepOnExit(take);
    });
    void this.init();
  }

  private async init(): Promise<void> {
    try {
      await this.store.open();
      await this.checkPending();
      this.record.disabled = false;
    } catch {
      this.opts.hint('无法打开练习记录，请检查浏览器的本地存储权限', { error: true });
    }
  }

  private async checkPending(): Promise<void> {
    const n = await this.store.pending();
    const label = n ? `练习记录 · ${n} 条待保存` : '练习记录';
    el('history-label').textContent = this.historyBtn.title = label;
    this.historyBtn.setAttribute('aria-label', label);
    this.historyBtn.classList.toggle('pending', n > 0);
  }

  get active(): boolean {
    return !!this.recording;
  }

  receive(data: Uint8Array, time: number, portId: string): void {
    if (!this.recording || portId !== this.port) return;
    this.recording.receive(data, time);
    if (!this.checkpoint && this.recording.take.noteCount) this.backup();
  }

  devicesChanged(): void {
    if (this.recording && !this.opts.midi.inputs.some((input) => input.id === this.port)) void this.toggle(true);
  }

  /** 第一音立即存，之后定期覆盖同一份草稿，切到后台时再存一次。 */
  private backup(): void {
    const r = this.recording;
    if (!r?.take.noteCount || this.checkpoint === r.take.events.length) return;
    this.checkpoint = r.take.events.length;
    void this.store.put({ take: r.snapshot(), status: 'draft', folder: this.store.folder }).catch(() => {
      if (this.recording !== r) return;
      this.opts.hint('临时备份失败，请尽快点“结束并保存”', { error: true });
    });
  }

  private async toggle(interrupted = false): Promise<void> {
    if (this.busy || this.history.open) return;
    this.busy = this.record.disabled = this.historyBtn.disabled = true;
    try {
      if (this.recording) await this.finish(this.recording, interrupted);
      else await this.begin();
    } catch (err) {
      this.opts.hint(cancelled(err) ? '已取消，尚未开始记录' : err instanceof Error ? err.message : '无法开始记录', { error: !cancelled(err) });
    } finally {
      this.busy = this.record.disabled = false;
      this.historyBtn.disabled = this.active;
    }
  }

  private async begin(): Promise<void> {
    this.opts.beforeRecord();
    const midi = this.opts.midi;
    if (!midi.connected) {
      try {
        await midi.connect();
      } catch {
        throw new Error(midi.supported ? '无法连接电钢琴，请在浏览器中允许此页面使用 MIDI 设备' : '请用电脑 Chrome 在本机打开练习页');
      }
    }
    const inputs = midi.inputs;
    const input = inputs.find((i) => /roland digital piano/i.test(i.name ?? '')) ??
      inputs.find((i) => /fp-40/i.test(i.name ?? '')) ?? inputs[0];
    if (!input) throw new Error('还没找到电钢琴，请检查电源和 USB 线后再开始记录');
    try {
      await this.store.authorize();
    } catch (err) {
      if (cancelled(err)) throw err;
      throw new Error('未开始记录，请在“练习记录”中选择可写入的文件夹');
    }
    try {
      await input.open();
    } catch {
      throw new Error('琴键输入不可用，请重新连接电钢琴');
    }
    if (input.state !== 'connected' || input.connection !== 'open') throw new Error('无法读取琴键，请重新连接电钢琴');
    this.port = input.id;
    this.recording = new Recording(this.opts.context(), input.name || '电钢琴');
    this.checkpoint = 0;
    this.label.textContent = '结束并保存';
    this.record.setAttribute('aria-pressed', 'true');
    this.time.hidden = false;
    this.time.textContent = '00:00 · 0 音';
    this.timer = window.setInterval(() => {
      const r = this.recording;
      if (!r) return;
      const text = `${clockText(r.elapsed())} · ${r.take.noteCount} 音`;
      if (this.time.textContent !== text) this.time.textContent = text;
      this.backup();
    }, 500);
    this.opts.hint(`正在记录 · ${this.recording.take.device} · ${rangeText(this.recording.take)}`);
  }

  private async finish(recording: Recording, interrupted: boolean): Promise<void> {
    this.recording = undefined;
    this.port = undefined;
    window.clearInterval(this.timer);
    this.time.hidden = true;
    this.record.setAttribute('aria-pressed', 'false');
    this.label.textContent = '正在保存…';
    const take = recording.snapshot(interrupted);
    this.finishing = take;
    const prefix = interrupted ? '电钢琴已断开，' : '';
    try {
      if (!take.noteCount) {
        this.opts.hint(prefix + '没有收到按键，未留下空记录');
        return;
      }
      const entry: HistoryEntry = { take, status: 'pending', folder: this.store.folder };
      const saved = await this.save(entry);
      if (saved) {
        this.opts.hint(prefix + `已保存到「${entry.folder?.name}」 · ${clockText(take.durationMs)} · ${take.noteCount} 个音`);
      } else if (!this.store.supportsFolder) {
        downloadTake(take);
        this.opts.hint('已加入练习记录，文件已交给浏览器下载');
      } else {
        this.opts.hint(prefix + '文件夹写入失败，已保留在练习记录中，请点“补存文件”', { error: true });
      }
      await this.checkPending();
    } catch {
      downloadTake(take);
      this.opts.hint('练习记录写入失败，已改为下载备份，请检查下载列表', { error: true });
    } finally {
      this.finishing = undefined;
      this.label.textContent = '开始记录';
    }
  }

  /** 先提交浏览器副本，再写外部目录。文件没有全部写完时仍可重试。 */
  private async save(entry: HistoryEntry): Promise<boolean> {
    const metadataOnly = entry.status === 'saved';
    entry.status = entry.folder ? 'pending' : 'local';
    await this.store.put(entry);
    if (!entry.folder) return false;
    try {
      await writeTake(entry.folder, entry.take, metadataOnly);
    } catch {
      return false;
    }
    entry.status = 'saved';
    await this.store.put(entry);
    return true;
  }

  private notice(text: string): void {
    const status = el('history-notice');
    status.textContent = text;
    status.classList.toggle('saved', text === '已保存');
    status.hidden = !text;
  }

  private folderLabel(): void {
    const name = this.store.folder?.name;
    el('history-folder').textContent = name ? `保存到「${name}」` : this.store.supportsFolder ? '首次记录时选择保存位置' : '使用浏览器下载';
    this.folderBtn.textContent = name ? '更换文件夹' : '选择文件夹';
  }

  private async changeFolder(): Promise<void> {
    try {
      await this.store.chooseFolder();
      this.folderLabel();
      this.notice('新的练习将保存到这里，之前的记录保留在原处。');
    } catch (err) {
      if (!cancelled(err)) this.notice('无法访问文件夹，请选择其他位置。');
    }
  }

  private async showHistory(): Promise<void> {
    this.opts.clearHint();
    this.folderLabel();
    this.notice('');
    this.stars.checked = false;
    this.history.showModal();
    try {
      this.entries = await this.store.list();
      this.renderList();
    } catch {
      this.notice('无法读取练习记录，请检查浏览器的本地存储。');
    }
  }

  private renderList(): void {
    this.stopReplay?.();
    const list = el('history-list');
    const visible = this.entries.filter((e) => !this.stars.checked || e.take.favorite);
    list.replaceChildren(...visible.map((e) => this.row(e)));
    if (!visible.length) {
      const msg = document.createElement('li');
      msg.className = 'history-empty';
      msg.textContent = this.stars.checked ? '还没有收藏的练习' : '连接电钢琴，点“开始记录”或按 R，弹完再按一次。';
      list.append(msg);
    }
  }

  private row(entry: HistoryEntry): HTMLElement {
    const take = entry.take;
    const li = document.createElement('li');
    const head = document.createElement('div');
    const title = document.createElement('strong');
    const meta = document.createElement('small');
    const actions = document.createElement('div');
    head.className = 'take-head';
    actions.className = 'take-actions';
    title.textContent = take.score?.title ?? '自由练习';
    meta.textContent = [
      take.localTime.slice(0, 19).replace('T', ' '), take.score && rangeText(take), clockText(take.durationMs),
      `${take.noteCount} 个音`, take.interrupted && '中断记录',
    ].filter(Boolean).join(' · ');
    const update = async (patch: Partial<Pick<Take, 'favorite' | 'mark'>>, retry = false) => {
      li.inert = true;
      try {
        if (retry) {
          await this.store.authorize();
          entry.folder = this.store.folder;
        }
        Object.assign(take, patch);
        const saved = await this.save(entry);
        this.notice(saved ? '已保存' : this.store.supportsFolder ? '已保留在此浏览器，文件夹未更新。可重新选择文件夹后补存。' : '已保存在此浏览器');
        await this.checkPending();
      } catch (err) {
        if (!cancelled(err)) this.notice('未能保存，请检查文件夹权限，或先下载这一条。');
      } finally {
        li.inert = false;
        if (this.stars.checked && !take.favorite) this.renderList();
        else refresh();
      }
    };
    const star = button('', () => void update({ favorite: !take.favorite }));
    const mark = document.createElement('select');
    mark.setAttribute('aria-label', '练习标记');
    for (const text of ['', '待复盘', '新弹法']) mark.add(new Option(text || '无标记', text));
    mark.onchange = () => void update({ mark: mark.value as Take['mark'] });
    const retry = button('补存文件', () => void update({}, true));
    const refresh = () => {
      star.textContent = take.favorite ? '★ 已收藏' : '☆ 收藏';
      star.setAttribute('aria-pressed', String(take.favorite));
      mark.value = take.mark;
      retry.hidden = entry.status === 'saved' || entry.status === 'local';
      retry.textContent = entry.status === 'draft' ? '恢复并保存' : '补存文件';
    };
    refresh();
    const play = button('回放', () => void this.listen(take, li, play));
    head.append(title, star);
    actions.append(play, mark, retry, button('下载', () => downloadTake(take)));
    li.append(head, meta, actions);
    return li;
  }

  private async listen(take: Take, li: HTMLElement, play: HTMLButtonElement): Promise<void> {
    const playing = play.classList.contains('on');
    this.stopReplay?.();
    if (playing) return;
    this.opts.beforeReplay();
    const bar = document.createElement('div');
    const progress = document.createElement('input');
    const time = document.createElement('span');
    const notes = document.createElement('strong');
    bar.className = 'take-progress';
    progress.type = 'range';
    progress.setAttribute('aria-label', '回放位置');
    progress.max = String(take.durationMs);
    progress.value = '0';
    progress.oninput = () => this.replay.seek(Number(progress.value));
    bar.append(progress, time, notes);
    li.append(bar);
    bar.scrollIntoView({ block: 'nearest' });
    play.classList.add('on');
    play.textContent = '停止';
    this.stopReplay = () => {
      this.replay.stop();
      this.stopReplay = undefined;
      bar.remove();
      play.classList.remove('on');
      play.textContent = '回放';
    };
    const fifths = take.score?.fifths ?? 0;
    try {
      await this.replay.play(take, (ms, keys) => {
        progress.value = String(Math.round(ms));
        time.textContent = clockText(ms);
        showLabels(notes, keys.sort((a, b) => a - b).map((key) => {
          const n = spell(key, fifths);
          return labelFor(n.step, n.alter, fifths, 'number', n.octave);
        }));
        if (ms >= take.durationMs) this.stopReplay?.();
      });
    } catch {
      this.stopReplay?.();
      this.notice('无法回放，请检查声音输出设备。');
    }
  }
}
