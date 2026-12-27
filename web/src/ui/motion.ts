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
export function enter(element: Element | null, distance = 4) {
  const mode = motion()
  if (element && mode !== 'off') {
    if (mode === 'simple') {
      animate(element, { opacity: [0.65, 1] }, { duration: 0.1 })
    } else {
      animate(
        element,
        { opacity: [0.55, 1], transform: ['translateY(' + distance + 'px)', 'none'] },
        { duration: 0.16, ease: [0.2, 0.74, 0.28, 1] },
      )
    }
  }
}
