import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowRight, Globe2, Search as Magnifier, X } from 'lucide-preact'
import { books } from '../data/catalog'
import { definitionRows, hasChinese } from '../data/dictionary'
import { search, type SearchResult } from '../data/library'
import { bookOf, normalize, onlineQuery, type Entry } from '../data/model'
import { lookup } from '../platform/dictionary'
import { panel, progress, searchQuery } from '../store'
import { Empty, Heading, MarkButton, Sound } from '../ui/shared'

function Result({ entry, update }: { entry: SearchResult; update?: (result: Entry) => void }) {
  const { word } = entry
  const { senses, related } = definitionRows(word)
  const gloss = senses[0]
  return (
    <li class="word-row search-row">
      <button
        class="row-body"
        onClick={() => {
          panel.value = { word: entry, update }
        }}
      >
        <span class="word-label">
          <b lang="en">{word.name}</b>
          <small>
            {word.online ? '在线词典' : books[bookOf(entry.key)].title}
            {entry.editions && ' 等 ' + entry.editions.length + ' 本词书'}
          </small>
        </span>
        <span class="gloss">{gloss ? (gloss.prefix + ' ' + gloss.body).trim() : related[0]?.text}</span>
        {word.online && !hasChinese(word.trans[0]) && (
          <small class="translation-note">中文翻译暂时不可用，点此打开详情重试</small>
        )}
        <span class="sr-only">查看完整释义</span>
      </button>
      <Sound text={word.name} />
      <MarkButton entry={entry} />
    </li>
  )
}

function Online({ query }: { query: string }) {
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
        <Result entry={entry} update={setEntry} />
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
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState(false)
  const [limit, setLimit] = useState(15)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    setError(false)
    setResults([])
    setLimit(15)
    setSearching(!!q)
    if (!q) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const words = await search(q, selected)
        if (active) setResults(words)
      } catch {
        if (active) setError(true)
      } finally {
        if (active) setSearching(false)
      }
    }, 80)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [q, selected, retry])
  const exact = results.length > 0 && normalize(results[0].word.name) === q
  return (
    <main class="content narrow">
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
            if (e.key === 'Escape') searchQuery.value = ''
            if (e.key === 'Enter' && !e.isComposing && results.length && !searching)
              panel.value = { word: results[0] }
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
              ? '正在查找…'
              : error
                ? '词书加载失败'
                : results.length
                  ? '本地结果 · ' + results.length + ' 词'
                  : '本地词书中没有匹配的词条'}
            {error && (
              <button class="quiet" onClick={() => setRetry((n) => n + 1)}>
                重试
              </button>
            )}
          </div>
          {onlineQuery.test(q) && !searching && !exact && <Online key={q} query={q} />}
          {results.length > 0 && (
            <ul class="word-list">
              {results.slice(0, limit).map((entry) => (
                <Result key={entry.key} entry={entry} />
              ))}
            </ul>
          )}
          {onlineQuery.test(q) && exact && <Online key={q} query={q} />}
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
