import { useState } from 'preact/hooks'
import { ChevronDown, Volume2 } from 'lucide-preact'
import { definitionRows, hasChinese } from '../data/dictionary'
import { lemmas, type SearchResult } from '../data/library'
import { books } from '../data/catalog'
import { bookOf, isOnline, normalize, wordId, type Word } from '../data/model'
import { lookup } from '../platform/dictionary'
import { recallEstimate } from '../learning/schedule'
import { changed, progress, voice } from '../store'
import { Dialog, MarkButton, Sound } from './shared'

export function phonetic(word: Word) {
  return (
    progress.value.settings.accent === 'US' ? word.usphone || word.ukphone : word.ukphone || word.usphone
  )?.replace(/^\/|\/$/g, '')
}

export function highlightMatch(text: string, query?: string, compact = false) {
  if (!query || !text.includes(query)) return text
  const start = text.indexOf(query)
  const before = compact && start > 10 ? '…' + text.slice(start - 7, start) : text.slice(0, start)
  return (
    <>
      {before}
      <mark class="query-match">{query}</mark>
      {text.slice(start + query.length)}
    </>
  )
}

function Example({ word }: { word: Word }) {
  const [sentence, translation] = word.example!
  const plain = (value: string) =>
    normalize(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const head = plain(word.name)
  // Split into React text nodes: imported content is never interpreted as markup.
  const exact = plain(sentence).indexOf(head)
  const pieces = sentence.split(/([a-zA-ZÀ-ÖØ-öø-ÿ'’-]+)/)
  const phrase = head.includes(' ') && exact >= 0
  return (
    <div class="example">
      <div lang="en" data-say={sentence}>
        <button
          data-control
          class="icon inline-sound"
          aria-label="朗读例句"
          onClick={() => voice(sentence)}
        >
          <Volume2 size={18} />
        </button>
        <span>
          {phrase ? (
            <>
              {sentence.slice(0, exact)}
              <strong>{sentence.slice(exact, exact + head.length)}</strong>
              {sentence.slice(exact + head.length)}
            </>
          ) : (
            pieces.map((piece, i) => {
              const key = plain(piece)
              return key === head || lemmas(key).has(head) ? <strong key={i}>{piece}</strong> : piece
            })
          )}
        </span>
      </div>
      {translation && <p>{translation}</p>}
    </div>
  )
}

export function Definition({
  word,
  study = false,
  highlight,
}: {
  word: Word
  study?: boolean
  highlight?: string
}) {
  const { senses, related } = definitionRows(word)
  const [expanded, setExpanded] = useState(false)
  const visible = study && !expanded ? senses.slice(0, 3) : senses
  const long =
    visible.length > 1 ||
    visible.some(({ body }) => body.length > 14) ||
    (word.example?.[0].length ?? 0) > 66
  return (
    <div class={'definition' + (long ? ' long' : '')}>
      <div class="senses">
        {visible.map(({ prefix, body }, i) => (
          <div class="meaning" key={i}>
            {prefix && <span class="pos">{prefix}</span>}
            <span>{highlightMatch(body, highlight)}</span>
          </div>
        ))}
        {word.english && <small>中文机译</small>}
        {study && senses.length > 3 && (
          <button
            class="quiet"
            data-control
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '收起释义' : '展开其余 ' + (senses.length - 3) + ' 条释义'}{' '}
            <ChevronDown size={15} />
          </button>
        )}
      </div>
      {word.example?.[0] && <Example word={word} />}
      {related.length > 0 && (
        <details data-control open={!study || !senses.length}>
          <summary>
            相关词与词组 <ChevronDown size={17} />
          </summary>
          {related.map(({ term, text }, i) => (
            <div key={i} class="related">
              {term && <b lang="en">{term}</b>}
              <span>{highlightMatch(text, highlight)}</span>
            </div>
          ))}
        </details>
      )}
      {word.english && (
        <details data-control>
          <summary>
            英文原义 <ChevronDown size={17} />
          </summary>
          {word.english.map((line, i) => (
            <p key={i} lang="en">
              {line}
            </p>
          ))}
        </details>
      )}
      {word.online && (
        <small class="credits" data-control>
          来源{' '}
          <a
            href={'https://en.wiktionary.org/wiki/' + encodeURIComponent(word.name)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Wiktionary
          </a>{' '}
          · Free Dictionary API · CC BY-SA 3.0
        </small>
      )}
    </div>
  )
}

export function WordPanel({
  entry: initial,
  update,
}: {
  entry: SearchResult
  update?: (result: SearchResult) => void
}) {
  const [entry, setEntry] = useState(initial)
  const [word, setWord] = useState(entry.word)
  const [translating, setTranslating] = useState(false)
  const [message, setMessage] = useState('')
  const due = progress.value.due[entry.key]
  const memory = due?.memory
  const recall = recallEstimate(due)
  async function retry() {
    setTranslating(true)
    try {
      const result = await lookup(normalize(word.name), new AbortController().signal, true)
      if (!result.english) throw Error()
      setWord(result)
      update?.({ key: entry.key, word: result })
      setMessage('')
      const st = progress.peek()
      const mark = st.fuzzy[wordId(entry.key, word.name)]
      const due = st.due[entry.key]
      if (mark) mark.word = result
      if (due) due.word = result
      const pending = [st.session, ...Object.values(st.paused ?? {})].flatMap(
        (s) => s?.items.filter((item) => item.key === entry.key) ?? [],
      )
      pending.forEach((item) => {
        item.word = result
      })
      if (mark || due || pending.length) changed()
    } catch {
      setMessage('译文暂时不可用，请稍后重试。')
    } finally {
      setTranslating(false)
    }
  }
  return (
    <Dialog title="单词详情">
      <div class="word-detail">
        <div class="word-detail-head">
          <h3 lang="en">{word.name}</h3>
          <div class="sounds">
            {word.ukphone && (
              <span>
                {word.online ? '音标' : '英'} /{word.ukphone}/ <Sound text={word.name} accent="GB" />
              </span>
            )}
            {word.usphone && (
              <span>
                美 /{word.usphone}/ <Sound text={word.name} accent="US" />
              </span>
            )}
            {!word.ukphone && !word.usphone && <Sound text={word.name} />}
          </div>
          {initial.editions && (
            <label class="setting detail-edition">
              释义来源
              <select
                value={entry.key}
                onChange={(e) => {
                  const next = initial.editions!.find((d) => d.key === e.currentTarget.value)!
                  setEntry(next)
                  setWord(next.word)
                }}
              >
                {initial.editions.map((d) => (
                  <option key={d.key} value={d.key}>
                    {books[bookOf(d.key)].name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isOnline(entry.key) && !hasChinese(word.trans[0]) && (
            <div class="actions">
              <button class="subtle" onClick={retry} disabled={translating}>
                {translating ? '正在翻译…' : '重试翻译释义'}
              </button>
              <small role="status">{message}</small>
            </div>
          )}
        </div>
        <Definition word={word} key={entry.key} highlight={initial.highlight} />
        {memory && recall !== undefined && (
          <details class="memory">
            <summary>
              预计回忆率 {recall}% <ChevronDown size={17} />
            </summary>
            <p>
              共评分 {memory.reps} 次，复习遗忘 {memory.lapses} 次。
            </p>
            <p>
              按 FSRS 评分估算，记忆稳定性约 {memory.stability.toFixed(1)} 天，难度{' '}
              {memory.difficulty.toFixed(1)} / 10。
            </p>
          </details>
        )}
        <div class="word-detail-foot">
          <MarkButton entry={{ key: entry.key, word }} />
        </div>
      </div>
    </Dialog>
  )
}
