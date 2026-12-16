import { android } from './storage'
import type { Preferences } from '../data/model'

let playId = 0
export function stopSpeaking() {
  playId++
  android?.stopSpeaking?.()
  window.speechSynthesis?.cancel()
}

export async function speak(
  text: string,
  accent: Preferences['accent'],
  report: (message: string) => void,
) {
  stopSpeaking()
  const id = playId
  if (android?.speakEnglish?.(text, accent) ?? android?.speak?.(text)) return
  const synth = window.speechSynthesis
  if (!synth) return report('请在设备上启用英语语音。')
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
  line.rate = 0.93
  line.onerror = (e) => {
    if (id === playId && !['canceled', 'interrupted'].includes(e.error)) report('无法播放这段英语。')
  }
  synth.speak(line)
}
