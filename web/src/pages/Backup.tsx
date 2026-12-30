import { useEffect, useRef, useState } from 'preact/hooks'
import { Download, RotateCcw, Upload } from 'lucide-preact'
import { decode, maxBytes } from '../data/backup'
import { compactBackup, portable } from '../data/library'
import { syncSessionDay } from '../learning/session'
import { dateKey, type Progress } from '../data/model'
import { books } from '../data/catalog'
import { android } from '../platform/storage'
import { busy, importProgress, progress, report, storage } from '../store'
import { Dialog } from '../ui/shared'

type Preview = { name: string; progress: Progress; undo?: boolean }

function Comparison({ data }: { data: Progress }) {
  const local = progress.value
  const cursors = books.flatMap((book, index) => {
    const before = local.cursor[index] || 0
    const after = data.cursor[index] || 0
    return before || after ? [{ name: book.title, before, after, total: book.total }] : []
  })
  const rewound = cursors.filter((row) => row.before > row.after).length
  const lost = Object.keys(local.fuzzy).filter((id) => !data.fuzzy[id]).length
  const rows: { name: string; before: number; after: number; total?: number }[] = [
    { name: '模糊单词', before: Object.keys(local.fuzzy).length, after: Object.keys(data.fuzzy).length },
    { name: '复习计划', before: Object.keys(local.due).length, after: Object.keys(data.due).length },
    ...cursors,
  ]
  const warnings = [
    rewound && rewound + ' 本词书的进度会回退',
    lost && lost + ' 个本机模糊词不在备份中',
  ].filter(Boolean)
  return (
    <>
      <table class="backup-compare">
        <caption class="sr-only">恢复前后词数对比</caption>
        <thead>
          <tr>
            <th scope="col">项目</th>
            <th scope="col">本机</th>
            <th scope="col">恢复后</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, before, after, total }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{before}</td>
              <td class={before > after ? 'decrease' : ''}>
                {before > after && '↓ '}
                {after}
                {total && <small> / {total}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {warnings.length > 0 && <p class="decrease">{warnings.join('，')}。</p>}
    </>
  )
}

export function Backup({ onBack }: { onBack?: () => void } = {}) {
  const input = useRef<HTMLInputElement>(null)
  const [undo, setUndo] = useState<Progress>()
  const [snapshot, setSnapshot] = useState<Progress>()
  const [preview, setPreview] = useState<Preview>()
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const pending = loading || busy.value
  useEffect(() => {
    storage
      .previous('undo')
      .then(setUndo)
      .catch(() => setStatus('无法读取上次导入记录。'))
    storage
      .previous('migration')
      .then(setSnapshot)
      .catch(() => setStatus('无法读取升级快照。'))
  }, [])
  async function exportBackup() {
    setLoading(true)
    try {
      const text = await portable(progress.peek())
      const filename = 'Wordleaf-' + dateKey() + (preview ? '-before-restore' : '') + '.json'
      if (android) android.exportBackup(text, filename)
      else {
        const link = document.createElement('a')
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
        link.href = url
        link.download = filename
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 30000)
        setStatus('已发起备份下载。')
      }
    } catch (e) {
      report(e)
    } finally {
      setLoading(false)
    }
  }
  async function read(file: File) {
    setLoading(true)
    try {
      if (file.size > maxBytes) throw Error('文件超过 32 MB。')
      const { date, progress } = decode(await file.text())
      setPreview({ name: new Date(date).toLocaleString('zh-CN'), progress })
      setStatus('')
    } catch (e) {
      report(e)
    } finally {
      setLoading(false)
    }
  }
  async function apply(source: Preview) {
    setLoading(true)
    try {
      const copy: Progress = JSON.parse(JSON.stringify(source.progress))
      syncSessionDay(copy)
      await compactBackup(copy)
      if (input.current?.isConnected) await importProgress(copy, source.undo)
    } catch (e) {
      report(e)
    } finally {
      setLoading(false)
    }
  }
  const data = preview?.progress
  return (
    <Dialog title={preview ? '恢复预览' : '学习记录备份'} onBack={preview ? undefined : onBack}>
      <input
        hidden
        type="file"
        accept=".json,application/json"
        ref={input}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void read(file)
        }}
      />
      {preview && data ? (
        <div class="stack">
          <small>{preview.name}</small>
          <h3>
            {data.chosen ? books[data.selected].name : '尚未选书'} · 每日目标 {data.goal} 词
          </h3>
          <Comparison data={data} />
          <p>
            {preview.undo
              ? '确认后将恢复到上次导入前，覆盖当前的记录。'
              : '确认后将替换本机记录，两端数据不会合并。24 小时内可在此撤销。'}
          </p>
          <button class="subtle" disabled={pending} onClick={exportBackup}>
            <Download size={17} />
            先导出本机备份
          </button>
          {(pending || status) && <small role="status">{pending ? '处理中…' : status}</small>}
          <div class="actions">
            <button class="primary" disabled={pending} onClick={() => apply(preview)}>
              确认恢复
            </button>
            <button class="secondary" disabled={pending} onClick={() => setPreview(undefined)}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <div class="stack">
          <p>进度保存在当前设备。换设备时可用 JSON 文件转移记录，支持导入 32 MB 以内的旧版备份。</p>
          <button class="primary" disabled={pending} onClick={exportBackup}>
            <Download size={18} />
            导出备份
          </button>
          <button class="secondary" disabled={pending} onClick={() => input.current?.click()}>
            <Upload size={18} />
            选择备份文件
          </button>
          {undo && (
            <button
              class="quiet"
              disabled={pending}
              onClick={() => {
                setStatus('')
                setPreview({ name: '上次导入前', progress: undo, undo: true })
              }}
            >
              <RotateCcw size={15} />
              恢复到上次导入前
            </button>
          )}
          {snapshot && (
            <button
              class="quiet"
              disabled={pending}
              onClick={() => {
                setStatus('')
                setPreview({ name: '升级前的记录', progress: snapshot })
              }}
            >
              <RotateCcw size={15} />
              恢复升级前的快照
            </button>
          )}
          <small role="status">{pending ? '处理中…' : status}</small>
        </div>
      )}
    </Dialog>
  )
}
