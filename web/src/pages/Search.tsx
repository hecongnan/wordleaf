import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { ArrowRight, Globe2, Search as Magnifier, X } from 'lucide-preact'
import { books } from '../data/catalog'
import { definitionRows, hasChinese } from '../data/dictionary'
import { loadBook, search, suggest, type SearchResult } from '../data/library'
import { bookOf, normalize, onlineQuery, type Entry } from '../data/model'
import { lookup } from '../platform/dictionary'
import { panel, progress, searchQuery } from '../store'
import { WordLabel } from '../ui/EntryList'
import { highlightMatch } from '../ui/Definition'
import { Empty, Heading, MarkButton, Sound } from '../ui/shared'

const RECENT_KEY = 'wordleaf-recent'
function loadRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 8) : []
  } catch {
    return []
  }
}
function saveRecent(list: string[]) {
  try {
    if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)))
    else localStorage.removeItem(RECENT_KEY)
  } catch {
    /* ignore private storage restrictions */
  }
}

function Result({
  entry,
  update,
  onPick,
}: {
  entry: SearchResult
  update?: (result: Entry) => void
  onPick?: (name: string) => void
}) {
  const { word, highlight } = entry
  const { senses, related } = definitionRows(word)
  const first = senses[0]
  const gloss = first ? (first.prefix + ' ' + first.body).trim() : related[0]?.text
  const match =
    highlight &&
    (senses.find((s) => s.body.includes(highlight)) ??
      related
        .map((r) => ({ prefix: r.term || '', body: r.text }))
        .find((s) => s.body.includes(highlight)))
  return (
    <li class="word-row search-row">
      <button
        class="row-body"
        onClick={() => {
          onPick?.(word.name)
          panel.value = { word: entry, update }
        }}
      >
        <WordLabel
          name={word.name}
          source={
            <>
              {word.online ? '在线词典' : books[bookOf(entry.key)].title}
              {entry.editions && ' 等 ' + entry.editions.length + ' 本词书'}
            </>
          }
          gloss={
            match ? (
              <>
                {normalize(match.prefix) !== normalize(word.name) && match.prefix + ' '}
                {highlightMatch(match.body, highlight, true)}
              </>
            ) : (
              gloss
            )
          }
        />
        {word.online && !hasChinese(word.trans[0]) && (
          <small class="translation-note">中文翻译暂时不可用，点此打开详情重试</small>
        )}
        <span class="sr-only">查看完整释义</span>
      </button>
      <Sound text={word.name} />
      <MarkButton entry={entry} compact />
    </li>
  )
}

function Online({ query, onPick }: { query: string; onPick: (name: string) => void }) {
  const [entry, setEntry] = useState<Entry>()
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function request() {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setStatus('正在查询英文词条和中文释义…')
    try {
      const word = await lookup(query, controller.signal)
      if (controller.signal.aborted) return
      setEntry({ key: 'api:' + query, word })
      setStatus('')
    } catch (e) {
      if (!controller.signal.aborted)
        setStatus(
          e instanceof Error && /[\u3400-\u9fff]/.test(e.message)
            ? e.message
            : '在线查询失败，请检查网络后重试。',
        )
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  if (entry)
    return (
      <ul class="word-list">
        <Result entry={entry} update={setEntry} onPick={onPick} />
      </ul>
    )
  return (
    <div class="online">
      <button class="subtle" disabled={loading} onClick={request}>
        <Globe2 size={18} />
        {status && !loading ? '重新查询' : '在线查词'} <ArrowRight size={16} />
      </button>
      <small role="status">
        {status || '查询时将向 Free Dictionary API 发送单词、向 MyMemory 发送英文释义。'}
      </small>
    </div>
  )
}

export function Search() {
  const q = normalize(searchQuery.value)
  const selected = progress.value.selected
  const input = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState('')
  const [ready, setReady] = useState(0)
  const [error, setError] = useState(0)
  const [limit, setLimit] = useState(15)
  const [retry, setRetry] = useState(0)
  const [recent, setRecent] = useState<string[]>(loadRecent)
  function remember(word: string) {
    const clean = word.trim()
    if (!clean) return
    setRecent((prev) => {
      const next = [clean, ...prev.filter((w) => w.toLowerCase() !== clean.toLowerCase())].slice(0, 8)
      saveRecent(next)
      return next
    })
  }
  useLayoutEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    let active = true
    setReady(0)
    setError(0)
    books.forEach((_, i) =>
      loadBook(i).then(
        () => {
          if (active) setReady((n) => n + 1)
        },
        () => {
          if (active) setError((n) => n + 1)
        },
      ),
    )
    return () => {
      active = false
    }
  }, [retry])
  useLayoutEffect(() => {
    setLimit(15)
    const timer = setTimeout(() => setTerm(q), 22)
    return () => clearTimeout(timer)
  }, [q])
  const results = useMemo(() => (term === q ? search(q, selected) : []), [term, q, selected, ready])
  const searching = term !== q || ready + error < books.length
  const exact = results.length > 0 && normalize(results[0].word.name) === q
  const suggestions = useMemo(
    () => (!searching && q && results.length === 0 ? suggest(q) : []),
    [searching, q, results.length, ready],
  )
  return (
    <main class="content narrow search-page">
      <Heading>搜索单词</Heading>
      <div class="input-wrap">
        <Magnifier size={22} />
        <input
          type="search"
          ref={input}
          placeholder="输入英文单词、短语或中文释义"
          aria-label="搜索单词或中文释义"
          value={searchQuery.value}
          autoComplete="off"
          autoCapitalize="none"
          spellcheck={false}
          maxLength={120}
          onInput={(e) => {
            searchQuery.value = e.currentTarget.value
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && searchQuery.value) {
              e.preventDefault()
              searchQuery.value = ''
            }
            if (e.key === 'Enter' && !e.isComposing && results.length && !searching) {
              remember(results[0].word.name)
              panel.value = { word: results[0] }
            }
          }}
        />
        {searchQuery.value && (
          <button
            class="icon"
            aria-label="清空搜索"
            onClick={() => {
              searchQuery.value = ''
              input.current?.focus()
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      {!q ? (
        <Empty title="查词典">
          <p>七本词书可离线查询，更多英文词条可在线查找。</p>
          {recent.length > 0 && (
            <div class="recent-box">
              <div class="recent-head">
                <small>最近查词</small>
                <button
                  class="quiet"
                  onClick={() => {
                    saveRecent([])
                    setRecent([])
                  }}
                >
                  清空
                </button>
              </div>
              <div class="actions centered">
                {recent.map((word) => (
                  <button
                    key={word}
                    class="secondary recent-chip"
                    onClick={() => {
                      searchQuery.value = word
                    }}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div class="actions centered">
            {['previous', 'costume', '遇见'].map((word) => (
              <button
                key={word}
                class="secondary"
                onClick={() => {
                  searchQuery.value = word
                }}
              >
                {word}
              </button>
            ))}
          </div>
        </Empty>
      ) : (
        <>
          <div class="list-caption" role="status">
            {searching
              ? results.length
                ? '本地结果 · ' + results.length + ' 词，查找中…'
                : '正在查找…'
              : error
                ? error + ' 本词书加载失败，已找到 ' + results.length + ' 词'
                : results.length
                  ? '本地结果 · ' + results.length + ' 词'
                  : '本地词书中没有匹配的词条'}
            {error > 0 && !searching && (
              <button class="quiet" onClick={() => setRetry((n) => n + 1)}>
                重试
              </button>
            )}
          </div>
          {suggestions.length > 0 && (
            <div class="suggest-box">
              <small>你是不是要找</small>
              <div class="actions">
                {suggestions.map((word) => (
                  <button
                    key={word}
                    class="subtle suggest-chip"
                    onClick={() => {
                      searchQuery.value = word
                    }}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          )}
          {onlineQuery.test(q) && !searching && !exact && <Online key={q} query={q} onPick={remember} />}
          {results.length > 0 && (
            <ul class="word-list">
              {results.slice(0, limit).map((entry) => (
                <Result key={entry.key} entry={entry} onPick={remember} />
              ))}
            </ul>
          )}
          {onlineQuery.test(q) && exact && <Online key={q} query={q} onPick={remember} />}
          {limit < results.length && (
            <button class="more-list secondary" onClick={() => setLimit(limit + 30)}>
              加载更多
            </button>
          )}
        </>
      )}
    </main>
  )
}
