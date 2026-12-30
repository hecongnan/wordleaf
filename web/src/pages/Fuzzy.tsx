import { useState } from 'preact/hooks'
import { ArrowRight, Trash2 } from 'lucide-preact'
import { books } from '../data/catalog'
import { useViewState } from '../ui/viewState'
import { bookOf, isOnline } from '../data/model'
import { sessionFor } from '../learning/session'
import { busy, launch, navigate, progress, remove } from '../store'
import { EntryList } from '../ui/EntryList'
import { Empty, Heading } from '../ui/shared'

export function Fuzzy() {
  const st = progress.value
  const [managing, setManaging] = useState(false)
  const [selection, setSelection] = useState(new Set<string>())
  const [filter, setFilter] = useViewState('filter', 0)
  const [source, setSource] = useViewState('source', 'all')
  const marks = Object.entries(st.fuzzy)
    .map(([id, mark]) => {
      const due = st.due[mark.key]
      return {
        ...mark,
        id,
        origin: isOnline(mark.key) ? '在线词典' : books[bookOf(mark.key)].name,
        sourceTitle: isOnline(mark.key) ? '在线词典' : books[bookOf(mark.key)].title,
        count: st.marks[id] || 1,
        misses: due?.memory?.lapses || 0,
        streak: due?.streak || 0,
        postponed: due?.postponed,
        last: due?.studiedAt ?? due?.memory?.lastReviewAt,
      }
    })
    .reverse()
  const sources = new Set(marks.map((m) => m.origin))
  if (source !== 'all') sources.add(source)
  const filtered = marks
    .filter((m) => {
      if (source !== 'all' && source !== m.origin) return false
      if (filter === 1) return m.count > 1 || m.misses >= 2
      if (filter === 2) return m.streak >= 3
      return true
    })
    .sort((a, b) => (filter === 1 ? b.count + b.misses - (a.count + a.misses) : b.added - a.added))
  const ids = filtered.map((m) => m.id)
  const selected = ids.filter((id) => selection.has(id))
  const active = managing ? selected : ids
  function toggle(id: string) {
    const next = new Set(selection)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelection(next)
  }
  function finish() {
    setManaging(false)
    setSelection(new Set())
  }
  const action = !managing && !filter && source === 'all' && sessionFor(st, 'fuzzy')
  return (
    <main class="content narrow">
      <Heading>模糊单词</Heading>
      {marks.length === 0 ? (
        <Empty title="还没有模糊单词">
          <p>背词时点书签标记想再练习的词，也可以在背词设置中开启双击标记。</p>
          <button class="primary" onClick={() => navigate('home')}>
            去学习 <ArrowRight size={18} />
          </button>
        </Empty>
      ) : (
        <>
          <div class="filters">
            <div class="segments">
              {['最近添加', '反复遗忘', '可移出'].map((label, i) => (
                <button
                  key={i}
                  aria-pressed={filter === i}
                  onClick={() => {
                    setFilter(i)
                    setSelection(new Set())
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div class="filter-tools">
              <select
                aria-label="词书筛选"
                value={source}
                onChange={(e) => {
                  setSource(e.currentTarget.value)
                  setSelection(new Set())
                }}
              >
                <option value="all">全部词书</option>
                {[...sources].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button class="quiet" onClick={() => (managing ? finish() : setManaging(true))}>
                {managing ? '取消' : '批量管理'}
              </button>
            </div>
          </div>
          <div class="list-caption">
            {managing ? (
              <button onClick={() => setSelection(new Set(selected.length === ids.length ? [] : ids))}>
                {selected.length === ids.length ? '取消全选' : '全选'} · 已选 {selected.length}
              </button>
            ) : (
              <span>共 {filtered.length} 词</span>
            )}
            <div class="actions">
              {managing && (
                <button
                  class="danger"
                  disabled={!selected.length}
                  onClick={() => {
                    remove(selected)
                    finish()
                  }}
                >
                  移出
                </button>
              )}
              <button
                class="primary"
                disabled={!active.length || busy.value}
                onClick={() => launch(action ? { resume: 'fuzzy' } : { mode: 'fuzzy', ids: active })}
              >
                {action ? '继续复习' : managing ? '复习所选' : '专项复习'} <ArrowRight size={16} />
              </button>
            </div>
          </div>
          {filter === 2 && (
            <p class="filter-hint">精确模式下连续三次选「记得」或「简单」的单词，可自行移出。</p>
          )}
          {filter === 1 && <p class="filter-hint">多次标记或反复遗忘的单词会出现在这里。</p>}
          {filtered.length === 0 ? (
            <Empty title="暂无符合条件的单词">
              <button
                class="secondary"
                onClick={() => {
                  setFilter(0)
                  setSource('all')
                }}
              >
                查看全部
              </button>
            </Empty>
          ) : (
            <EntryList
              items={filtered}
              selection={managing ? { ids: selection, toggle } : undefined}
              detail={(m) => (
                <>
                  {[
                    source === 'all' && m.sourceTitle,
                    m.count > 1 && '标记 ' + m.count + ' 次',
                    m.postponed && '已延后复习',
                    m.streak >= 3 && '连续记住 ' + m.streak + ' 次',
                    m.last &&
                      '上次 ' +
                        new Date(m.last).toLocaleDateString('zh-CN', {
                          month: 'numeric',
                          day: 'numeric',
                        }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </>
              )}
              swipe={managing ? undefined : (m) => remove([m.id])}
              controls={(m) =>
                !managing && (
                  <button
                    class="icon remove"
                    aria-label={'移出 ' + m.word.name}
                    onClick={() => remove([m.id])}
                  >
                    <Trash2 size={18} />
                  </button>
                )
              }
            />
          )}
        </>
      )}
    </main>
  )
}
