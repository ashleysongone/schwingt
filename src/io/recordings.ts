import { strToU8, zipSync } from 'fflate';
import { Take, takeMidi } from '../model/recording';

type Folder = FileSystemDirectoryHandle & {
  queryPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
};

const picker = (window as Window & {
  showDirectoryPicker?: (opts: { id: string; mode: 'readwrite'; startIn: 'music' }) => Promise<Folder>;
}).showDirectoryPicker;

export interface HistoryEntry {
  take: Take;
  status: 'draft' | 'pending' | 'saved' | 'local';
  /** 更换保存位置后，修改收藏仍然更新原来的文件。 */
  folder?: Folder;
}

const EMERGENCY_PREFIX = 'schwingt.unfinished.';

/** 刷新时异步数据库事务可能来不及提交。最后一份快照同步交给浏览器，长记录仍有定期的数据库备份。 */
export function keepOnExit(take: Take): void {
  if (!take.noteCount) return;
  try {
    localStorage.setItem(EMERGENCY_PREFIX + take.id, JSON.stringify(take));
  } catch {
    // 空间不足时仍保留上次成功的备份。
  }
}

/** 避开 Windows 保留名、路径分隔符和结尾的空格或点。 */
function safeName(s: string): string {
  const clean = Array.from(s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')).slice(0, 48).join('').trim().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean)) return '_' + clean;
  return clean || '未命名';
}

export function takePath(take: Take): [string, string, string] {
  const [day, time] = take.localTime.split('T');
  const bars = take.score?.bars;
  const half = take.score?.half;
  const segment = bars ? `_第${bars[0]}-${bars[1]}小节` + (half ? half === 'first' ? '前半' : '后半' : '') : '';
  return [day, safeName(take.score?.title ?? '自由练习'), time.replace(/[:.]/g, '-') + segment + '_' + take.id.slice(0, 8)];
}

function jsonFor(take: Take, name: string): string {
  return JSON.stringify({ ...take, midiFile: name + '.mid', eventFields: ['elapsedMs', 'status', 'keyOrControl', 'value'] });
}

async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: string | Uint8Array<ArrayBuffer>): Promise<void> {
  const file = await dir.getFileHandle(name, { create: true });
  const writer = await file.createWritable();
  try {
    await writer.write(data);
    await writer.close();
  } catch (err) {
    await writer.abort().catch(() => {});
    throw err;
  }
}

export async function writeTake(dir: FileSystemDirectoryHandle, take: Take, metadataOnly = false): Promise<void> {
  const [day, title, name] = takePath(take);
  const dateDir = await dir.getDirectoryHandle(day, { create: true });
  const song = await dateDir.getDirectoryHandle(title, { create: true });
  if (!metadataOnly) await writeFile(song, name + '.mid', takeMidi(take));
  await writeFile(song, name + '.json', jsonFor(take, name));
}

/** 没有目录写入权限也能一次取回两个文件。 */
export function downloadTake(take: Take): void {
  const [day, title, name] = takePath(take);
  const bytes = zipSync({ [name + '.mid']: takeMidi(take), [name + '.json']: strToU8(jsonFor(take, name)) });
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = [day, title, name].join('_') + '.zip';
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** 独立于曲库，清理或更换谱子不会丢掉练习。写入等事务真正完成才算成功。 */
export class TakeStore {
  private db?: IDBDatabase;
  folder?: Folder;
  readonly supportsFolder = !!picker;

  async open(): Promise<void> {
    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('schwingt.practice', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('settings');
        const entries = req.result.createObjectStore('entries', { keyPath: 'take.id' });
        entries.createIndex('status', 'status');
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    });
    this.folder = await this.run('settings', 'readonly', (s) => s.get('folder'));
    await this.restoreOnOpen();
  }

  private async restoreOnOpen(): Promise<void> {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith(EMERGENCY_PREFIX))) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      let take: Take;
      try {
        take = JSON.parse(raw);
        if (!take || take.version !== 1 || EMERGENCY_PREFIX + take.id !== key || !Array.isArray(take.events)) continue;
      } catch {
        continue;
      }
      const old: HistoryEntry | undefined = await this.run('entries', 'readonly', (s) => s.get(take.id));
      if (!old || (old.status === 'draft' && old.take.events.length <= take.events.length)) {
        await this.put({ take, status: 'draft', folder: old?.folder ?? this.folder });
      }
      localStorage.removeItem(key);
    }
  }

  private run<T>(store: string, mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('浏览器无法保存练习记录'));
      const tx = this.db.transaction(store, mode);
      const req = action(tx.objectStore(store));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error('写入练习记录时中断'));
    });
  }

  async chooseFolder(): Promise<void> {
    if (!picker) return;
    this.folder = await picker.call(window, { mode: 'readwrite', startIn: 'music', id: 'schwingt-practice' });
    await this.run('settings', 'readwrite', (s) => s.put(this.folder, 'folder'));
  }

  /** 只能由用户点击触发授权。保存和自动备份本身不弹窗。 */
  async authorize(dir = this.folder): Promise<void> {
    if (!dir) return this.chooseFolder();
    const opts = { mode: 'readwrite' } as const;
    if ((await dir.queryPermission(opts)) === 'granted') return;
    if ((await dir.requestPermission(opts)) !== 'granted') throw new Error('请在练习记录里重新选择可写的文件夹');
  }

  put(entry: HistoryEntry): Promise<IDBValidKey> {
    return this.run('entries', 'readwrite', (s) => s.put(entry));
  }

  async list(): Promise<HistoryEntry[]> {
    const entries: HistoryEntry[] = await this.run('entries', 'readonly', (s) => s.getAll());
    return entries.sort((a, b) => b.take.startedAt.localeCompare(a.take.startedAt));
  }

  async pending(): Promise<number> {
    const count = (status: HistoryEntry['status']) => this.run('entries', 'readonly', (s) => s.index('status').count(status));
    const [drafts, pending] = await Promise.all([count('draft'), count('pending')]);
    return drafts + pending;
  }
}
