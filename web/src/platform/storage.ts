import Dexie, { type Table } from 'dexie'
import { checkedSize, clean, decode, encode } from '../data/backup'
import { dateKey, emptyProgress, type Progress, type Word } from '../data/model'

export interface Android {
  readProgress(): string
  saveProgress(text: string): boolean
  speak(text: string): boolean
  speakEnglish?(text: string, accent: string): boolean
  speakWithRate?(text: string, accent: string, rate: number, id: number): boolean
  stopSpeaking?(): void
  versionName(): string
  exportBackup(text: string, name: string): void
  checkUpdate(): void
  autoUpdate?(): void
  setNight?(dark: boolean): void
  lowMemory?(): boolean
}

declare global {
  interface Window {
    WordleafLocal?: Android
    Wordleaf: { back(): boolean; flush(): void }
  }
}

type Snapshot = { key: string; text: string; revision: number; created: number }
type CachedWord = { query: string; word: Word; time: number }
export class Database extends Dexie {
  snapshots!: Table<Snapshot, string>
  words!: Table<CachedWord, string>
  constructor() {
    super('Wordleaf')
    this.version(1).stores({ snapshots: 'key', words: 'query,time' })
  }
}

const storageKey = 'wordleaf1'
const undoKey = 'wordleaf-before-import'
const lifetime = 86400000
export const android = typeof window !== 'undefined' ? window.WordleafLocal : undefined
export const database = new Database()
function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

function parse(text: string, salvage = false) {
  if (!text) return
  try {
    const data = JSON.parse(text)
    if (salvage && (!data?.cursor || !data.days)) return
    return { progress: clean(data, { salvage }), migrated: data.schema !== 3, raw: text }
  } catch {
    return
  }
}

const conflict = '其他窗口已更新学习进度。请先导出本页记录，再重新打开词叶。'
const full = '未能保存进度，请检查设备空间并导出备份。'
export class ProgressStore {
  private storage?: Storage
  private db?: Database
  private committed = 0
  private writing: Promise<void> = Promise.resolve()
  private epoch = 0
  warning = ''

  constructor(
    private native: Pick<Android, 'readProgress' | 'saveProgress'> | undefined = android,
    storage = browserStorage(),
    db: Database | undefined = database,
  ) {
    this.storage = storage
    this.db = db
  }
  private local(key: string) {
    try {
      return this.storage?.getItem(key) || ''
    } catch {
      return ''
    }
  }
  private mirror(key: string, text: string) {
    try {
      if (!this.storage) return false
      this.storage.setItem(key, text)
      return true
    } catch {
      return false
    }
  }

  async load() {
    const candidates: string[] = []
    let active: Snapshot | undefined
    if (this.native) {
      try {
        candidates.push(this.native.readProgress())
      } catch {
        this.warning = '设备存储读取失败，请检查备份。'
      }
    }
    if (!this.native) {
      try {
        active = await this.db?.snapshots.get('active')
        if (this.db) candidates.push(active?.text || '')
      } catch {
        this.db = undefined
      }
    }
    candidates.push(this.local(storageKey))
    const records = [...new Set(candidates)].map((t) => parse(t)).filter((r) => r !== undefined)
    const best = records.sort((a, b) => b.progress.revision - a.progress.revision)[0]
    const chosen = best ?? candidates.map((t) => parse(t, true)).find(Boolean)
    if (!chosen) {
      if (candidates.some(Boolean)) {
        this.warning = '已有记录无法识别，原始内容已保留。请在数据与设置中恢复备份。'
        await this.archive('migration', candidates.find(Boolean)!)
      }
      return emptyProgress()
    }
    const state = chosen.progress
    // Before 2.0.1, revealing the first card could leave no dated study events.
    // An older matching snapshot proves that card was opened before today.
    if (
      state.session &&
      !state.session.day &&
      active?.text === chosen.raw &&
      active.created > 0 &&
      active.created < new Date().setHours(0, 0, 0, 0)
    )
      state.session.day = dateKey(new Date(active.created))
    this.committed = state.revision
    if (chosen.migrated || !best) {
      const preserved = await this.archive('migration', chosen.raw)
      if (!preserved) this.warning = '迁移快照保存失败，请先导出学习记录。'
      if (!best) this.warning = '已恢复可读取的部分记录，请核对学习进度。'
    }
    if (chosen.migrated || !best || candidates[0] !== chosen.raw) {
      state.revision++
      try {
        await this.save(state)
      } catch (error) {
        this.warning = String(error)
      }
    } else if (this.native && candidates[candidates.length - 1] !== chosen.raw) {
      this.mirror(storageKey, chosen.raw)
    }
    return state
  }

  // Capture the value at enqueue time. Each write finishes before a later import can replace it.
  save(progress: Progress, checkpoint?: string | null) {
    const revision = progress.revision
    if (revision <= this.committed) return Promise.resolve()
    const text = checkedSize(JSON.stringify(progress))
    const epoch = this.epoch
    const commit = async () => {
      if (epoch !== this.epoch || revision <= this.committed) return
      if (this.native) {
        if (!this.native.saveProgress(text)) throw Error(full)
      } else if (this.db) {
        const table = this.db.snapshots
        await this.db.transaction('rw', table, async () => {
          const prior = await table.get('active')
          if (prior && prior.revision > this.committed) throw Error(conflict)
          if (checkpoint === null) await table.delete('undo')
          else if (checkpoint)
            await table.put({
              key: 'undo',
              text: checkpoint,
              revision: this.committed,
              created: Date.now(),
            })
          await table.put({ key: 'active', text, revision, created: Date.now() })
        })
      } else if (!this.mirror(storageKey, text)) throw Error(full)
      if (this.native || this.db) this.mirror(storageKey, text)
      this.committed = revision
    }
    const task = this.writing.then(commit)
    this.writing = task.catch(() => {})
    return task
  }

  // On pagehide IndexedDB may be suspended before its transaction completes.
  flush(progress: Progress) {
    if (progress.revision <= this.committed) return
    const text = checkedSize(JSON.stringify(progress))
    if (this.native) {
      if (!this.native.saveProgress(text)) throw Error(full)
      this.epoch++
      this.committed = progress.revision
    } else {
      const raw = this.local(storageKey)
      if (raw && raw !== text && (parse(raw)?.progress.revision ?? 0) > this.committed)
        throw Error(conflict)
    }
    if (!this.mirror(storageKey, text) && !this.native && !this.db) throw Error(full)
  }

  private async archive(key: 'migration' | 'undo', text: string) {
    try {
      if (this.db) {
        await this.db.snapshots.put({ key, text, revision: this.committed, created: Date.now() })
        return true
      }
    } catch {
      /* A private browser can have a smaller IndexedDB quota than localStorage. */
    }
    return this.mirror(key === 'undo' ? undoKey : 'wordleaf-migration', text)
  }
  async previous(key: 'migration' | 'undo') {
    const record = await this.db?.snapshots.get(key).catch((error) => {
      if (!this.native) throw error
      this.db = undefined
      return undefined
    })
    const local = key === 'undo' ? undoKey : 'wordleaf-migration'
    const text = record?.text || this.local(local)
    if (!text) return
    if (key === 'migration') return parse(text, true)?.progress
    try {
      const { date, progress } = decode(text)
      const age = Date.now() - Date.parse(date)
      if (age >= 0 && age < lifetime) return progress
    } catch {
      /* Clean an invalid legacy undo record. */
    }
    await this.clearUndo()
  }
  private async clearUndo() {
    try {
      this.storage?.removeItem(undoKey)
    } catch {
      /* unavailable */
    }
    await this.db?.snapshots.delete('undo')
  }
  async replace(current: Progress, next: Progress, undo = false) {
    await this.writing
    next.revision = Math.max(this.committed, current.revision) + 1
    const checkpoint = undo ? null : encode(current)
    if (this.db && !this.native) {
      // The checkpoint and its replacement must succeed or fail together.
      await this.save(next, checkpoint)
      try {
        this.storage?.removeItem(undoKey)
      } catch {
        /* No fallback copy. */
      }
      return
    }
    if (checkpoint) {
      // The Android bridge and the browser cannot share a database transaction.
      // Save the snapshot first and put the old one back if Android rejects the write.
      const old = await this.db?.snapshots.get('undo')
      const local = this.local(undoKey)
      if (this.db) {
        await this.db.snapshots.put({
          key: 'undo',
          text: checkpoint,
          revision: this.committed,
          created: Date.now(),
        })
      } else if (!this.mirror(undoKey, checkpoint)) {
        throw Error('无法创建撤销备份，请清理空间后重试。')
      }
      try {
        await this.save(next)
      } catch (error) {
        if (this.db) {
          if (old) await this.db.snapshots.put(old)
          else await this.db.snapshots.delete('undo')
        } else if (local) this.mirror(undoKey, local)
        else this.storage?.removeItem(undoKey)
        throw error
      }
    } else await this.save(next)
    if (undo) await this.clearUndo().catch(() => {})
  }
}
