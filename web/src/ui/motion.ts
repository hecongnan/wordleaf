import { animate } from 'motion/mini'
import { progress } from '../store'
import { android } from '../platform/storage'

const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
const limited =
  !!android && (android.lowMemory?.() || navigator.hardwareConcurrency <= 2 || (memory ?? 4) <= 2)

export function motion() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off'
  const mode = progress.peek().settings.motion
  return limited && mode === 'full' ? 'simple' : mode
}
export function enter(element: Element | null, distance = 6) {
  const mode = motion()
  if (element && mode !== 'off') {
    if (mode === 'simple') {
      animate(element, { opacity: [0.65, 1] }, { duration: 0.1 })
    } else {
      animate(
        element,
        { opacity: [0.55, 1], transform: ['translateY(' + distance + 'px)', 'none'] },
        { duration: 0.18, ease: [0.2, 0.74, 0.28, 1] },
      )
    }
  }
}
export function touchFeedback(event: PointerEvent) {
  if (
    !event.isPrimary ||
    event.button !== 0 ||
    motion() !== 'full' ||
    !(event.target instanceof Element)
  )
    return
  const sheet = event.target.closest<HTMLElement>('#sheet')
  if (sheet && !event.target.closest('[data-control],summary,a')) {
    const spot = document.createElement('span')
    const bounds = sheet.getBoundingClientRect()
    spot.className = 'touch-ink'
    spot.setAttribute('aria-hidden', 'true')
    spot.style.left = event.clientX - bounds.left + 'px'
    spot.style.top = sheet.scrollTop + event.clientY - bounds.top + 'px'
    sheet.appendChild(spot)
    spot.animate(
      [
        { opacity: 0.16, transform: 'scale(.25)' },
        { opacity: 0, transform: 'scale(1.8)' },
      ],
      { duration: 200, easing: 'ease-out' },
    ).onfinish = () => spot.remove()
    return
  }
  const button = event.target.closest('button:not([disabled]),.nav-link')
  if (!button || !button.animate || getComputedStyle(button).overflow === 'visible') return
  const wave = document.createElement('span')
  const bounds = button.getBoundingClientRect()
  wave.className = 'ink-wave'
  wave.ariaHidden = 'true'
  wave.style.left = event.clientX - bounds.x + 'px'
  wave.style.top = event.clientY - bounds.y + 'px'
  const scale = Math.max(bounds.height, bounds.width) / 10
  button.appendChild(wave)
  wave.animate(
    [
      { opacity: 0.18, transform: 'scale(.2)' },
      { opacity: 0, transform: 'scale(' + scale + ')' },
    ],
    { duration: 300, easing: 'cubic-bezier(.22,.72,.19,1)' },
  ).onfinish = () => wave.remove()
}

export function leaves(host: HTMLElement | null, effect: 'fall' | 'collect' | 'scatter' = 'fall') {
  if (!host || motion() !== 'full' || !host.animate) return
  const small = effect !== 'fall'
  const amount = small ? 7 : 14
  const height = small ? 0 : host.offsetHeight
  for (let i = 0; i < amount; i++) {
    const leaf = document.createElement('i')
    leaf.className = small ? 'spark' : 'falling-leaf'
    leaf.style.left = (small ? 50 : Math.random() * 95) + '%'
    leaf.style.top = small ? '40%' : '-10%'
    host.appendChild(leaf)
    const x = small ? (Math.random() - 0.5) * 90 : Math.random() * 140 - 70
    const y = small ? -(25 + Math.random() * 28) : height * 1.1
    leaf.animate(
      [
        { transform: 'translate(0,0) rotate(0)', opacity: 0 },
        { opacity: 0.95, offset: 0.2 },
        {
          transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + (180 + Math.random() * 320) + 'deg)',
          opacity: 0,
        },
      ],
      {
        duration: small ? 440 : 2400,
        direction: effect === 'collect' ? 'reverse' : 'normal',
        delay: Math.random() * (small ? 140 : 700),
        easing: small ? 'ease-out' : 'ease-in-out',
      },
    ).onfinish = () => leaf.remove()
  }
}
// Keep only the old title for the brief fade. The new card and controls are
// immediately interactive, even during rapid swipes.
export function depart(head: HTMLElement | null, layer: HTMLElement | null, direction: -1 | 1) {
  const word = head?.querySelector<HTMLElement>('.focus-word')
  if (!layer || !word || motion() !== 'full') return
  const rect = word.getBoundingClientRect()
  const area = layer.getBoundingClientRect()
  if (rect.top < area.top || rect.bottom > area.bottom) return
  const label = document.createElement('span')
  label.lang = 'en'
  label.textContent = word.textContent
  const style = getComputedStyle(word)
  Object.assign(label.style, {
    position: 'absolute',
    left: rect.left - area.left + 'px',
    top: rect.top - area.top + 'px',
    width: rect.width + 'px',
    font: style.font,
    letterSpacing: style.letterSpacing,
  })
  layer.replaceChildren(label)
  label.animate(
    [
      { opacity: 0.64, transform: 'translateX(0)' },
      { opacity: 0, transform: 'translateX(' + direction * 22 + 'px)' },
    ],
    { duration: 112, easing: 'ease-out' },
  ).onfinish = () => label.remove()
}
