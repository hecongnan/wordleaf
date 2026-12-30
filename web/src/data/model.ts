import { z } from 'zod'
import { books } from './catalog'

// WebViews run with a strict script policy, including when the app is offline.
z.config({ jitless: true })
const count = z.int().nonnegative()
const time = count.max(8640000000000000)
const bookIndex = count.max(books.length - 1)
const sentence = z.string().max(16384)
const name = z
  .string()
  .max(256)
  .refine((s) => !!s.trim())
export const wordSchema = z.object({
  name,
  usphone: z.string().max(256).optional(),
  ukphone: z.string().max(256).optional(),
  trans: z.array(sentence).min(1).max(512).optional(),
  example: z.array(sentence).max(8).optional(),
  english: z.array(sentence).max(512).optional(),
  online: z.boolean().optional(),
})
export type WordRef = z.infer<typeof wordSchema>
export type Word = WordRef & { trans: string[] }
export type Entry = { key: string; word: Word }

export const memorySchema = z.object({
  stability: z.number().positive().max(36500),
  difficulty: z.number().min(1).max(10),
  state: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  lastReviewAt: time.positive(),
  reps: count,
  lapses: count,
  learningStep: count.max(2),
  rating: count.min(1).max(4),
})
export type Due = {
  word: WordRef
  interval: number
  at: number
  studiedAt?: number
  memory?: z.infer<typeof memorySchema>
  streak?: number
  postponed?: boolean
}
export type Mark = {
  key: string
  word: WordRef
  added: number
}
export const preferences = z.object({
  scene: z.enum(['auto', 'dawn', 'day', 'dusk', 'night']).default('auto'),
  motion: z.enum(['full', 'simple', 'off']).default('full'),
  precise: z.boolean().default(false),
  listening: z.boolean().default(false),
  doubleTap: z.boolean().default(false),
  phonetic: z.boolean().default(false),
  autoSpeak: z.boolean().default(false),
  slowSpeech: z.boolean().default(false),
  accent: z.enum(['US', 'GB']).default('US'),
  checkUpdates: z.boolean().default(true),
})
export type Preferences = z.infer<typeof preferences>
const item = z.object({
  key: z.string().max(256),
  originalKey: z.string().max(256).optional(),
  word: wordSchema,
  kind: z.enum(['learn', 'review', 'fuzzy', 'past']),
  marked: z.boolean().optional(),
})
export type StudyItem = z.infer<typeof item>
export const sessionSchema = z
  .object({
    mode: z.enum(['learn', 'review', 'fuzzy']),
    plan: z.enum(['daily', 'timed', 'extra']).optional(),
    day: z.iso.date().optional(),
    book: bookIndex,
    items: z.array(item).min(1).max(100000),
    start: count,
    position: count,
    completed: count,
    revealed: z.boolean(),
    readInstead: z.literal(true).optional(),
    elapsed: count,
    targetMinutes: count.max(10).optional(),
  })
  .refine(
    (s) =>
      (!s.plan || (s.mode === 'learn' && (!s.targetMinutes || s.plan === 'timed'))) &&
      s.position <= s.completed &&
      s.completed <= s.items.length &&
      s.start <= books[s.book].total &&
      s.items.every((e, i) => e.kind !== 'past' || i < s.completed),
  )
export type Session = z.infer<typeof sessionSchema>
export type Mode = Session['mode']
export const sessionKinds = ['daily', 'timed', 'extra', 'review', 'fuzzy'] as const
export type SessionKind = (typeof sessionKinds)[number]
export function sessionKind(s: Session): SessionKind {
  if (s.mode !== 'learn') return s.mode
  // Older groups only recorded the length of the countdown.
  return s.targetMinutes ? 'timed' : (s.plan ?? 'daily')
}
export type Daily = { reviews: number; seconds: number }
export interface Progress {
  schema: 3
  catalogRevision: 1
  revision: number
  selected: number
  chosen: boolean
  goal: number
  cursor: Record<string, number>
  days: Record<string, number>
  stats: Record<string, Daily>
  saved: Record<string, Word>
  due: Record<string, Due>
  fuzzy: Record<string, Mark>
  marks: Record<string, number>
  settings: Preferences
  session?: Session
  paused?: Partial<Record<SessionKind, Session>>
}
export function emptyProgress(): Progress {
  return {
    schema: 3,
    catalogRevision: 1,
    revision: 0,
    selected: 0,
    chosen: false,
    goal: 20,
    cursor: {},
    days: {},
    stats: {},
    saved: {},
    due: {},
    fuzzy: {},
    marks: {},
    settings: preferences.parse({}),
  }
}

export function dateKey(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
}
export const normalize = (value: string) => value.trim().toLowerCase().replace(/’/g, "'")
export const wordId = (key: string, word: string) =>
  key.startsWith('api:') ? key : key.split('-')[0] + ':' + normalize(word)
export const bookOf = (key: string) => Number(key.split('-')[0])
export const isOnline = (key: string) => key.startsWith('api:')
export function localKey(key: string) {
  const ref = /^(0|[1-9]\d*)-(0|[1-9]\d*)$/.exec(key)
  return ref && Number(ref[2]) < books[Number(ref[1])]?.total
}
export const onlineQuery = /^[a-z][a-z '-]{0,79}$/
export const fullWord = (word: WordRef): word is Word => !!word.trans?.length
export const compact = (key: string, word: WordRef): WordRef =>
  isOnline(key) ? word : { name: word.name }
