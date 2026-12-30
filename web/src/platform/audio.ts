import { signal } from '@preact/signals'
import { android } from './storage'
import type { Preferences } from '../data/model'

export const speaking = signal(false)
let serial = Date.now() % 1_000_000_000
let cancel: (() => void) | undefined

export function stopSpeaking() {
  serial++
  speaking.value = false
  const stop = cancel
  cancel = undefined
  stop?.()
}

export async function speak(
  text: string,
  accent: Preferences['accent'],
  report: (message: string) => void,
  rate = 0.93,
) {
  stopSpeaking()
  const id = serial
  let timer = 0
  const unavailable = '请在系统设置中安装离线英语语音。'
  function cleanup() {
    window.clearTimeout(timer)
    window.removeEventListener('wordleaf-speech', nativeEvent)
  }
  function finish(error?: string) {
    if (id !== serial) return
    cleanup()
    cancel = undefined
    serial++
    speaking.value = false
    if (error) report(error)
  }
  function watch(ms: number) {
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (id !== serial) return
      stopSpeaking()
      report('朗读超时，请重试。')
    }, ms)
  }
  function started() {
    if (id !== serial) return
    speaking.value = true
    // Some engines never send an end event. This is a safety limit, not the playback clock.
    watch(Math.max(30000, text.length * 300))
  }
  function nativeEvent(event: Event) {
    const detail = (event as CustomEvent).detail
    if (detail?.id !== id) return
    if (detail.state === 'start') started()
    else finish(detail.state === 'error' ? unavailable : undefined)
  }

  try {
    if (android?.speakWithRate) {
      window.addEventListener('wordleaf-speech', nativeEvent)
      cancel = () => {
        cleanup()
        android?.stopSpeaking?.()
      }
      watch(8000)
      if (android.speakWithRate(text, accent, rate, id)) return
      cleanup()
      cancel = undefined
    } else if (android?.speakEnglish?.(text, accent) ?? android?.speak?.(text)) {
      // Legacy containers have no playback events.
      cancel = () => {
        cleanup()
        android?.stopSpeaking?.()
      }
      speaking.value = true
      timer = window.setTimeout(() => finish(), Math.min(3500, Math.max(900, text.length * 80)))
      return
    }

    const synth = window.speechSynthesis
    if (!synth) return finish(unavailable)
    if (!synth.getVoices().length) {
      await new Promise<void>((resolve) => {
        function ready() {
          clearTimeout(timer)
          synth.removeEventListener('voiceschanged', ready)
          resolve()
        }
        timer = window.setTimeout(ready, 750)
        cancel = ready
        synth.addEventListener('voiceschanged', ready)
      })
    }
    if (id !== serial) return
    const voices = synth.getVoices().filter((v) => v.localService && /^en[-_]/i.test(v.lang))
    const voice =
      voices.find((v) => v.lang.replace('_', '-').toUpperCase() === 'EN-' + accent) ?? voices[0]
    if (!voice) return finish(unavailable)
    const line = new SpeechSynthesisUtterance(text)
    line.voice = voice
    line.lang = voice.lang
    line.rate = rate
    line.onstart = started
    line.onend = () => finish()
    line.onerror = (e) =>
      finish(['canceled', 'interrupted'].includes(e.error) ? undefined : '无法播放这段英语。')
    cancel = () => {
      cleanup()
      synth.cancel()
    }
    watch(8000)
    synth.speak(line)
  } catch {
    finish('发音暂时不可用。')
  }
}
