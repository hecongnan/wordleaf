import { z } from 'zod'
import type { Word } from './model'

type Sense = { prefix: string; body: string }
type Related = { term?: string; text: string }
export const hasChinese = (text: string) => /[\u3400-\u9fff]/.test(text)
const originPattern =
  /[A-Za-z]\s*的?(?:ing形式|过去|现在分词|三单|第三人称|第二人称|复数|比较级|最高级|缩写|变形|变体|所有格|宾格|反身代词)/
const formPattern =
  /^(?:亦?作|也作|等于|亦称作|全称|简写为?|过去式|过去分词|现在分词|复数|名词|形容词|副词|动词|异体字)\s*[A-Za-z]/
const inlineTerm = /([\u3400-\u9fff；;）)])\s*(?=[A-Za-z][A-Za-z '’!?.<>-]*[：:])/g
export function definitionRows(word: Word) {
  const senses: Sense[] = [],
    related: Related[] = []
  // Older backups can have several related entries glued to a single sense.
  for (const raw of word.trans) {
    const separatePos = raw.replace(
      /([\u3400-\u9fff）)\]】>；;。，])\s*(?=(?:abbr|adj|adv|vt|vi|v|n|prep|conj|pron|interj|int|aux|num)\.)/g,
      '$1\n',
    )
    const lines = separatePos.replace(inlineTerm, '$1\n').split('\n')
    for (const line of lines) {
      const text = line.trim().replace(/[；;]$/, '')
      if (!text) continue
      const match = text.match(/^([A-Za-z][^：:]*?)[：:]\s*(.+)$/)
      if (
        match &&
        !word.online &&
        !/^[a-z]+\.\s/i.test(match[1]) &&
        /^[A-Za-z][A-Za-z ’'!?.<>-]*$/.test(match[1]) &&
        hasChinese(match[2])
      ) {
        const text = match[2].includes('|')
          ? [
              ...new Set(
                match[2]
                  .split(/\||,(?=[\u3400-\u9fff])/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              ),
            ].join('、')
          : match[2]
        related.push({ term: match[1].trim(), text })
      } else {
        const notes: string[] = []
        const meaning = text
          .replace(/[（(\[]([^()（）\[\]]+)[）)\]]/g, (whole, inner) => {
            const note = inner.trim()
            if (!formPattern.test(note) && !originPattern.test(note)) return whole
            notes.push(...note.split(/[，,、]\s*|\s+(?=过去分词|现在分词|第三人称单数)/).filter(Boolean))
            return ''
          })
          .replace(/[；;]\s*常作\s+([A-Za-z]+\s+[^；;]+)/g, (_, form) => {
            notes.push('常作 ' + form)
            return ''
          })
          .trim()
        if (/^也作\s+[a-z]/i.test(meaning)) notes.push(meaning)
        else if (meaning) senses.push(splitPosPrefix(meaning))
        for (const note of notes) related.push({ text: note })
      }
    }
  }
  return { senses, related }
}
const posPrefix =
  /^\s*((?:abbr|adj|adv|art|aux|conj|det|interj|int|num|part|prep|pron|modal|neg|vt|vi|v|n)\.(?:\/[a-z]+\.)*|短语)\s*(\S[\s\S]*)$/i
export function splitPosPrefix(text: string) {
  const value = String(text ?? '').trim()
  const match = value.match(posPrefix)
  return match ? { prefix: match[1], body: match[2].trim() } : { prefix: '', body: value }
}
function utf8Size(text: string) {
  let bytes = 0
  for (const char of text) {
    const code = char.codePointAt(0)!
    bytes += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4
  }
  return bytes
}
export function translationPieces(text: string) {
  const source = String(text ?? '').trim()
  if (!source) return []
  const pieces: string[] = []
  let piece = '',
    bytes = 0
  const pushPiece = () => {
    const trimmed = piece.trim()
    if (trimmed) {
      if (pieces.length === 5) return false
      pieces.push(trimmed)
    }
    piece = ''
    bytes = 0
    return true
  }
  for (const token of source.match(/\S+|\s+/g) || []) {
    const size = utf8Size(token)
    if (/^\s+$/.test(token)) {
      if (!piece) continue
      if (bytes + size > 450) {
        if (!pushPiece()) return []
        continue
      }
      piece += token
      bytes += size
      continue
    }
    if (size <= 450) {
      if (piece && bytes + size > 450) {
        if (!pushPiece()) return []
      }
      piece += token
      bytes += size
      continue
    }
    for (const char of token) {
      const charSize = utf8Size(char)
      if (bytes + charSize > 450) {
        if (!pushPiece()) return []
      }
      piece += char
      bytes += charSize
    }
  }
  if (piece.trim()) {
    if (pieces.length === 5) return []
    pieces.push(piece.trim())
  }
  return pieces
}
const onlineLabels: Record<string, string> = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  preposition: 'prep.',
  pronoun: 'pron.',
  conjunction: 'conj.',
  interjection: 'interj.',
  exclamation: 'interj.',
  determiner: 'det.',
  numeral: 'num.',
  article: 'art.',
  particle: 'part.',
}
const text = z.string().trim().max(16000).catch('')
const meaning = z.object({
  partOfSpeech: text,
  definitions: z.array(z.object({ definition: text, example: text }).nullable().catch(null)).catch([]),
})
const entry = z.object({
  phonetic: text,
  phonetics: z.array(z.object({ text }).nullable().catch(null)).catch([]),
  meanings: z.array(meaning.nullable().catch(null)).catch([]),
})
export function parseOnlineEntry(query: string, data: unknown): Word | null {
  if (!Array.isArray(data)) return null
  const trans = new Set<string>()
  let phonetic = '',
    example = ''
  for (const raw of data) {
    const part = entry.safeParse(raw).data
    if (!part) continue
    phonetic ||= part.phonetic || part.phonetics.find((p) => p?.text)?.text || ''
    for (const sense of part.meanings) {
      if (!sense) continue
      const pos = sense.partOfSpeech.toLowerCase()
      const prefix = Object.prototype.hasOwnProperty.call(onlineLabels, pos)
        ? onlineLabels[pos] + ' '
        : ''
      for (const def of sense.definitions) {
        if (!def?.definition) continue
        trans.add(prefix + def.definition)
        example ||= def.example
        if (trans.size >= 512) break
      }
      if (trans.size >= 512) break
    }
  }
  if (!trans.size) return null
  return {
    name: query,
    trans: [...trans],
    online: true,
    ukphone: phonetic.replace(/^\/|\/$/g, '').slice(0, 256),
    example: example ? [example, ''] : undefined,
  }
}
