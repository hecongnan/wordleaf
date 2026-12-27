import { useState } from 'preact/hooks'

// Scope filters to a history entry. Back restores the exact list the reader
// left, while opening a fresh copy of the same route uses its default view.
export function useViewState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => history.state?.view?.[key] ?? initial)
  function update(next: T) {
    const state = history.state
    history.replaceState({ ...state, view: { ...state?.view, [key]: next } }, '')
    setValue(next)
  }
  return [value, update] as const
}
