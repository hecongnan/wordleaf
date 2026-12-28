import { signal } from '@preact/signals'
import { android } from './storage'
import type { Preferences } from '../data/model'

export const speaking = signal(false)

let playId = 0
let playing: 'system' | 'browser' | undefined
let clearTimer = 0

export function stopSpeaking() {
  clearTimeout(clearTimer)
  speaking.value = false
  if (!playing) return
  playId++
  if (playing === 'system') android?.stopSpeaking?.()
  else window.speechSynthesis?.cancel()
  playing = undefined
}

export async function speak(
  text: string,
  accent: Preferences['accent'],
  report: (message: string) => void,
  rate = 0.93,
) {
  stopSpeaking()
  const id = playId
  if (android?.speakEnglish?.(text, accent) ?? android?.speak?.(text)) {
    playing = 'system'
    speaking.value = true
    clearTimer = window.setTimeout(() => {
      if (id === playId) speaking.value = false
    }, Math.min(3500, Math.max(900, text.length * 80)))
    return
  }
  const synth = window.speechSynthesis
  if (!synth) return report('请在设备上启用英语语音。')
  playing = 'browser'
  if (!synth.getVoices().length) {
    await new Promise<void>((resolve) => {
      function ready() {
        clearTimeout(timer)
        synth.removeEventListener('voiceschanged', ready)
        resolve()
      }
      const timer = setTimeout(ready, 750)
      synth.addEventListener('voiceschanged', ready)
    })
  }
  if (id !== playId) return
  const voices = synth.getVoices().filter((v) => v.localService && /^en[-_]/i.test(v.lang))
  const voice =
    voices.find((v) => v.lang.replace('_', '-').toUpperCase() === 'EN-' + accent) ?? voices[0]
  if (!voice) return report('设备缺少离线英语语音，请在系统设置中安装。')
  const line = new SpeechSynthesisUtterance(text)
  line.voice = voice
  line.lang = voice.lang
  line.rate = rate
  speaking.value = true
  line.onend = () => {
    if (id === playId) speaking.value = false
  }
  line.onerror = (e) => {
    if (id === playId) {
      speaking.value = false
      if (!['canceled', 'interrupted'].includes(e.error)) report('无法播放这段英语。')
    }
  }
  synth.speak(line)
}
