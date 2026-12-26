import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'

interface Gestures {
  id: string
  flip: () => void
  mark?: () => void
  read: (text: string) => void
  next: () => void
  previous: () => void
}
type Point = { x: number; y: number }
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 34
const point = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY })
const ignored = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-control],a,summary')

export function canSwipe(e: PointerEvent) {
  return (
    e.isPrimary &&
    e.button === 0 &&
    (e.pointerType !== 'touch' || !document.documentElement.hasAttribute('data-zoomed'))
  )
}

// Chromium can consume the very next tap to stop a fling. Claim only a
// single-finger horizontal drag, leaving vertical scrolling and pinch zoom native.
export function claimSwipe(e: TouchEvent, start: Point | null, leftOnly = false) {
  if (
    !start ||
    !e.cancelable ||
    e.touches.length !== 1 ||
    document.documentElement.hasAttribute('data-zoomed')
  )
    return
  const touch = e.touches[0]
  const dx = touch.clientX - start.x
  if (leftOnly && dx > 0) return
  if (Math.abs(dx) > Math.max(9, Math.abs(touch.clientY - start.y) * 1.6)) e.preventDefault()
}

export function useCardGestures(actions: Gestures) {
  const start = useRef<Point | null>(null)
  const last = useRef<Point | null>(null)
  const waiting = useRef(0)
  const holding = useRef(0)
  const suppress = useRef(false)
  const latest = useRef(actions)
  latest.current = actions
  function clear() {
    clearTimeout(waiting.current)
    clearTimeout(holding.current)
    waiting.current = 0
    last.current = null
    start.current = null
  }
  useLayoutEffect(() => clear, [actions.id])
  useEffect(() => {
    function interrupt(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('#sheet') || ignored(event.target))
        clear()
    }
    document.addEventListener('visibilitychange', clear)
    document.addEventListener('keydown', clear)
    document.addEventListener('pointerdown', interrupt, true)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      document.removeEventListener('keydown', clear)
      document.removeEventListener('pointerdown', interrupt, true)
    }
  }, [])
  function down(e: PointerEvent) {
    if (!e.isPrimary) {
      clear()
      suppress.current = true
      return
    }
    if (e.button !== 0 || ignored(e.target)) return
    // Claim the pair at second contact. A slower second release must not reveal
    // the first card while the user's finger is still on the glass.
    if (waiting.current && last.current && near(last.current, point(e))) clearTimeout(waiting.current)
    start.current = point(e)
    suppress.current = false
    const element = (e.target as Element).closest<HTMLElement>('[data-say]')
    if (element?.dataset.say) {
      const text = element.dataset.say
      holding.current = window.setTimeout(() => {
        clear()
        suppress.current = true
        actions.read(text)
      }, 500)
    }
  }
  function move(e: PointerEvent) {
    const origin = start.current
    if (!origin || !e.isPrimary) return
    const dx = e.clientX - origin.x,
      dy = e.clientY - origin.y
    if (Math.abs(dx) > 9 || Math.abs(dy) > 9) {
      clearTimeout(holding.current)
      clearTimeout(waiting.current)
      waiting.current = 0
      suppress.current = true
      if (Math.abs(dy) > Math.abs(dx)) start.current = null
    }
  }
  function up(e: PointerEvent) {
    clearTimeout(holding.current)
    if (!e.isPrimary || !start.current) return
    const dx = e.clientX - start.current.x
    const dy = e.clientY - start.current.y
    start.current = null
    if (canSwipe(e) && Math.abs(dx) > 52 && Math.abs(dx) > 1.6 * Math.abs(dy)) {
      clear()
      suppress.current = true
      if (dx > 0) actions.previous()
      else actions.next()
    }
  }
  function click(e: MouseEvent) {
    if (ignored(e.target)) return
    if (e.detail && (suppress.current || window.getSelection()?.toString())) {
      clear()
      return
    }
    if (!actions.mark || !e.detail) {
      clear()
      actions.flip()
      return
    }
    // Never commit a reveal before the second tap can claim the gesture.
    if (waiting.current && last.current && near(last.current, point(e))) {
      clear()
      actions.mark()
      return
    }
    clear()
    last.current = point(e)
    waiting.current = window.setTimeout(() => {
      waiting.current = 0
      if (latest.current.id === actions.id) latest.current.flip()
    }, 200)
  }
  return {
    onPointerDown: down,
    onTouchMove: (e: TouchEvent) => claimSwipe(e, start.current),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: clear,
    onClick: click,
    onContextMenu: (e: Event) => {
      if (!ignored(e.target)) e.preventDefault()
    },
  }
}
