import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { hydrate, resolveEntry } from '../data/library'
import { definitionRows } from '../data/dictionary'
import type { WordRef } from '../data/model'
import { panel, report } from '../store'
import { canSwipe, claimSwipe } from './gestures'
import { Sound } from './shared'

export type Row = { key: string; word: WordRef; id: string }
export function EntryList<T extends Row>({
  items,
  detail,
  controls,
  swipe,
  selection,
}: {
  items: T[]
  detail?: (row: T) => ComponentChildren
  controls?: (row: T) => ComponentChildren
  swipe?: (row: T) => void
  selection?: { ids: Set<string>; toggle: (id: string) => void }
}) {
  const [limit, setLimit] = useState(25)
  const [ready, setReady] = useState(0)
  const visible = items.slice(0, limit)
  const keys = visible.map((row) => row.id).join('|')
  useEffect(() => {
    let active = true
    if (visible.some((entry) => !resolveEntry(entry.key, entry.word))) {
      hydrate(visible)
        .then(() => {
          if (active) setReady((n) => n + 1)
        })
        .catch((e) => {
          if (active) report(e)
        })
    }
    return () => {
      active = false
    }
  }, [keys])
  const origin = useRef<{ x: number; y: number; id: string } | null>(null)
  return (
    <>
      <ul class="word-list" data-ready={ready}>
        {visible.map((item) => {
          const entry = resolveEntry(item.key, item.word)
          const gloss = entry && definitionRows(entry.word).senses[0]
          return (
            <li
              key={item.id}
              class={'word-row' + (swipe ? ' swipe' : '')}
              onPointerDown={(e) => {
                origin.current =
                  swipe && canSwipe(e) ? { x: e.clientX, y: e.clientY, id: item.id } : null
              }}
              onTouchMove={swipe ? (e) => claimSwipe(e, origin.current, true) : undefined}
              onPointerCancel={() => {
                origin.current = null
              }}
              onPointerUp={(e) => {
                const start = origin.current
                origin.current = null
                if (
                  start &&
                  e.isPrimary &&
                  swipe &&
                  start.id === item.id &&
                  start.x - e.clientX > 70 &&
                  Math.abs(start.y - e.clientY) < 35
                ) {
                  e.preventDefault()
                  swipe(item)
                }
              }}
            >
              {selection && (
                <input
                  type="checkbox"
                  aria-label={'选择 ' + item.word.name}
                  checked={selection.ids.has(item.id)}
                  onChange={() => selection.toggle(item.id)}
                />
              )}
              <button
                class="row-body"
                onClick={async () => {
                  if (selection) selection.toggle(item.id)
                  else {
                    try {
                      panel.value = { word: entry ?? (await hydrate([item]))[0] }
                    } catch (e) {
                      report(e)
                    }
                  }
                }}
              >
                <span class="word-label">
                  <b lang="en">{item.word.name}</b>
                </span>
                {gloss && (
                  <span class="gloss">
                    {gloss.prefix} {gloss.body}
                  </span>
                )}
                {detail && <small class="detail">{detail(item)}</small>}
              </button>
              {!selection && <Sound text={item.word.name} />}
              {controls?.(item)}
            </li>
          )
        })}
      </ul>
      {limit < items.length && (
        <button class="more-list secondary" onClick={() => setLimit(limit + 40)}>
          显示更多
        </button>
      )}
    </>
  )
}
