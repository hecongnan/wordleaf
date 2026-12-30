import 'fake-indexeddb/auto'
import { test, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { database, ProgressStore } from '../web/src/platform/storage'
import { checkedSize, clean, decode, encode, maxBytes } from '../web/src/data/backup'
import { books } from '../web/src/data/catalog'
import migration from '../web/src/data/migration.json'
import { dateKey, emptyProgress, normalize, wordId, type Word } from '../web/src/data/model'
import {
  definitionRows,
  hasChinese,
  parseOnlineEntry,
  splitPosPrefix,
  translationPieces,
} from '../web/src/data/dictionary'
import { lemmas } from '../web/src/data/library'

const base = {
  selected: 0,
  goal: 20,
  cursor: { 0: 1 },
  days: { '2026-01-01': 1 },
  due: {},
  saved: {},
  fuzzy: {},
}
const read = (name: string) => readFileSync('web/' + name, 'utf8')
const cards = (id: string): Word[] => JSON.parse(read(id + '.json'))
const local = (data?: unknown) => {
  const records: Record<string, string> = data ? { wordleaf1: JSON.stringify(data) } : {}
  return {
    getItem: (key: string) => records[key] || null,
    setItem: (key: string, value: string) => {
      records[key] = value
    },
    removeItem: (key: string) => {
      delete records[key]
    },
  } as Storage
}
afterEach(async () => {
  await database.snapshots.clear()
})

test('all seven books have valid, unique, named entries and renderable definitions', () => {
  let entries = 0
  for (const book of books) {
    const list = cards(book.id)
    expect(list).toHaveLength(book.total)
    const heads = new Set<string>()
    for (const word of list) {
      if (
        !/^\(?[A-Za-z0-9][ A-Za-z0-9.’'\-/&(),!?éÉüèàêö:;·]*$/.test(word.name) ||
        !word.trans?.every((line) => typeof line === 'string' && line.trim()) ||
        word.example?.some((line) => line.includes('COLLOINEXA'))
      )
        throw Error(word.name)
      const rows = definitionRows(word)
      if (
        !rows.senses.some((s) => hasChinese(s.body)) ||
        rows.senses.some((s) => splitPosPrefix(s.body).prefix.endsWith('.')) ||
        rows.senses.some((s) => !s.prefix || /[A-Za-z]{2,}.?[:：]|\|[\u4e00-\u9fff]/.test(s.body))
      ) {
        throw Error('Unlabelled sense or inline phrase in ' + book.id + ' / ' + word.name)
      }
      heads.add(normalize(word.name))
    }
    expect(heads.size).toBe(book.total)
    entries += list.length
  }
  expect(entries).toBe(32067)
  expect(Object.values(migration).flatMap((m) => Object.keys(m.removed))).toHaveLength(119)
})
test('old inline phrases and different parts of speech are separate from the headword', () => {
  const rows = definitionRows({
    name: 'costume',
    trans: ['n.服装；vt.给穿上服装costume: 服装|装束costume supervisor: 服装管理员'],
  })
  expect(rows.senses.map((s) => s.prefix)).toEqual(['n.', 'vt.'])
  expect(rows.related.map((r) => r.term)).toEqual(['costume', 'costume supervisor'])
  const legacy = definitionRows({
    name: 'preclude',
    trans: ['vt. 阻止preclude vt.：妨碍', 'Objection!：我反对！', 'gall<>appease：使焦躁<>平息'],
  })
  expect(legacy.senses).toHaveLength(1)
  expect(legacy.related.map((r) => r.term)).toEqual(['preclude vt.', 'Objection!', 'gall<>appease'])
  const word = cards('XDF_CET6_Luan').find((w) => w.name === 'previous')!
  expect(definitionRows(word).related).toHaveLength(3)
  expect(definitionRows(word).related[0].text).toBe('先的，前的、前一个、上一个')
  expect(definitionRows({ name: 'a', trans: ['n. example: 中文'] }).related).toHaveLength(0)
  expect(normalize(' DON’T ')).toBe("don't")
  expect(wordId('0-0', 'word')).not.toEqual(wordId('1-1', 'word'))
  expect(lemmas('running')).toContain('run')
  expect(lemmas('went')).toContain('go')
})
test('translation requests respect the byte limit, word boundaries and POS prefixes', () => {
  const long = 'alpha '.repeat(74) + 'extraordinary omega'
  const pieces = translationPieces(long)
  expect(pieces).toHaveLength(2)
  expect(pieces.every((p) => Buffer.byteLength(p) <= 450)).toBe(true)
  expect(pieces.join(' ')).toBe(long)
  expect(translationPieces('汉'.repeat(750))).toHaveLength(5)
  expect(translationPieces('汉'.repeat(751))).toHaveLength(0)
  expect(translationPieces('a'.repeat(900)).join('')).toBe('a'.repeat(900))
  expect(splitPosPrefix('interj. Hello')).toEqual({ prefix: 'interj.', body: 'Hello' })
  expect(splitPosPrefix('No. 1 choice').prefix).toBe('')
})
test('online responses validate their structure and preserve the original sense', () => {
  const e = parseOnlineEntry('hello', [
    null,
    {
      phonetics: [{}, { text: '/həˈloʊ/' }],
      meanings: [
        {
          partOfSpeech: 'noun',
          definitions: [{ definition: 'a greeting', example: 'Hello!' }, { definition: 'a greeting' }],
        },
        { partOfSpeech: 'constructor', definitions: [{ definition: 'Fallback' }] },
      ],
    },
  ])
  expect(e).toEqual({
    name: 'hello',
    trans: ['n. a greeting', 'Fallback'],
    ukphone: 'həˈloʊ',
    online: true,
    example: ['Hello!', ''],
  })
  expect(parseOnlineEntry('none', {})).toBeNull()
  expect(parseOnlineEntry('none', [{ meanings: [] }])).toBeNull()
})
test('v1 and v2 records map reordered directories by id and strip unrecognized fields', () => {
  const progress = {
    ...base,
    saved: { '0-0': { name: 'word', trans: ['词'], extra: 'discard' } },
    days: JSON.parse('{"__proto__":{"polluted":true},"2026-01-01":1}'),
  }
  for (const version of [1, 2]) {
    const restored = decode(
      JSON.stringify({
        format: 'Wordleaf',
        version,
        exportedAt: new Date(),
        books: [books[1].id],
        progress,
      }),
    ).progress
    expect(restored.selected).toBe(1)
    expect(restored.cursor[1]).toBe(1)
    expect(restored.saved['1-0']).toEqual({ name: 'word', trans: ['词'] })
    expect(restored.days.polluted).toBeUndefined()
  }
  expect(() => clean({ ...base, cursor: { 0: 999999 } })).toThrow(/格式无效/)
  expect(() =>
    clean({ ...base, saved: { '0-0': { name: 'word', trans: ['词'], example: { 0: 'bad' } } } }),
  ).toThrow()
  expect(() => clean({ ...base, saved: { '0-0': { name: 'x'.repeat(257), trans: ['词'] } } })).toThrow()
})
test('duplicate headwords and shifted cursors migrate exactly once', () => {
  const [old, index] = Object.entries(migration.XDF_CET6_Luan.removed)[0]
  const word = cards('XDF_CET6_Luan')[index]
  const record = clean({
    ...base,
    selected: 5,
    cursor: { 5: +old + 1 },
    due: { ['5-' + old]: { at: 100, interval: 2, word } },
  })
  const restored = decode(encode(record)).progress
  expect(restored.cursor[5]).toBe(+old)
  expect(restored.due['5-' + index].word.name).toBe(word.name)
})
test('backups enforce a 32 MiB UTF-8 limit', () => {
  const file = '词'.repeat(Math.floor(maxBytes / 3)) + ' '.repeat(maxBytes % 3)
  expect(checkedSize(file)).toBe(file)
  expect(() => checkedSize(file + ' ')).toThrow(/32 MB/)
})
test('an invalid mirror cannot displace a healthy Android record', async () => {
  const store = local({ ...base, selected: 99, revision: 99 })
  const native = {
    readProgress: () => JSON.stringify({ ...base, revision: 4 }),
    saveProgress: () => true,
  }
  const progress = await new ProgressStore(native, store).load()
  expect(progress.selected).toBe(0)
  expect(JSON.parse(store.getItem('wordleaf1')!).selected).toBe(0)
})
test('instant taps are the default and existing gesture choices survive upgrades and backups', () => {
  expect(emptyProgress().settings.doubleTap).toBe(false)
  for (const doubleTap of [true, false]) {
    const migrated = clean({ ...base, settings: { doubleTap } })
    expect(decode(encode(migrated)).progress.settings.doubleTap).toBe(doubleTap)
  }
})
test('only a matching old snapshot can date an undated first card', async () => {
  const created = Date.now() - 2 * 86400000
  const data = {
    ...emptyProgress(),
    revision: 12,
    chosen: true,
    session: {
      mode: 'learn',
      book: 0,
      start: 0,
      elapsed: 0,
      completed: 0,
      position: 0,
      revealed: true,
      items: [{ key: '0-0', kind: 'learn', word: { name: 'cancel' } }],
    },
  }
  await database.snapshots.put({ key: 'active', revision: 12, created, text: JSON.stringify(data) })
  const old = await new ProgressStore(undefined, local(data)).load()
  expect(old.session?.day).toBe(dateKey(new Date(created)))
  const newer = await new ProgressStore(undefined, local({ ...data, revision: 13 })).load()
  expect(newer.session?.day).toBeUndefined()
})
test('native save failure preserves the mirror, including a rejected import', async () => {
  const data = local(base)
  const native = { readProgress: () => '', saveProgress: () => false }
  const s = new ProgressStore(native, data)
  const old = clean(base)
  await expect(s.replace(old, { ...old, goal: 50 })).rejects.toThrow()
  expect(JSON.parse(data.getItem('wordleaf1')!).goal).toBe(20)
  native.saveProgress = () => {
    throw Error('full')
  }
  await expect(s.save({ ...old, revision: 3, goal: 60 })).rejects.toThrow()
  expect(JSON.parse(data.getItem('wordleaf1')!).goal).toBe(20)
})
test('browser retains migration and import snapshots and expires stale undo data', async () => {
  const data = local(base)
  const s = new ProgressStore(undefined, data)
  const migrated = await s.load()
  expect((await s.previous('migration'))?.cursor[0]).toBe(1)
  await s.replace(migrated, { ...emptyProgress(), goal: 50 })
  expect((await s.previous('undo'))?.goal).toBe(20)
  const fresh = new ProgressStore(undefined, data)
  const imported = await fresh.load()
  expect(imported.goal).toBe(50)
  await fresh.replace(imported, (await fresh.previous('undo'))!, true)
  expect(await fresh.previous('undo')).toBeUndefined()
  data.setItem('wordleaf-before-import', 'not JSON')
  expect(await s.previous('undo')).toBeUndefined()
  expect(data.getItem('wordleaf-before-import')).toBeNull()
})
test('stale tabs cannot overwrite a newer commit', async () => {
  const data = local()
  const s = new ProgressStore(undefined, data)
  const other = new ProgressStore(undefined, data)
  await Promise.all([s.load(), other.load()])
  await s.save({ ...emptyProgress(), goal: 30, revision: 1 })
  await expect(other.save({ ...emptyProgress(), revision: 1 })).rejects.toThrow(/窗口/)
  expect((await new ProgressStore(undefined, data).load()).goal).toBe(30)
})
test('a failed native replacement retains the last successful undo checkpoint', async () => {
  const storage = local()
  const android = { readProgress: () => '', saveProgress: () => true }
  const store = new ProgressStore(android, storage)
  const first = emptyProgress()
  const second = { ...emptyProgress(), goal: 45 }
  await store.replace(first, second)
  android.saveProgress = () => false
  await expect(store.replace(second, { ...emptyProgress(), goal: 12 })).rejects.toThrow()
  expect((await store.previous('undo'))?.goal).toBe(20)
  expect(JSON.parse(storage.getItem('wordleaf1')!).goal).toBe(45)
})
test('a stale import does not replace either of the two IndexedDB snapshots', async () => {
  const data = local()
  const first = new ProgressStore(undefined, data)
  const other = new ProgressStore(undefined, data)
  const current = { ...emptyProgress(), goal: 32 }
  await first.replace(emptyProgress(), current)
  await expect(
    other.replace({ ...emptyProgress(), goal: 33 }, { ...emptyProgress(), goal: 44 }),
  ).rejects.toThrow(/窗口/)
  expect((await first.previous('undo'))?.goal).toBe(20)
  expect((await first.load()).goal).toBe(32)
})
test('on cold start a flushed local mirror promotes itself into IndexedDB', async () => {
  const data = local({ ...emptyProgress(), revision: 4, goal: 23 })
  const storage = new ProgressStore(undefined, data)
  await storage.load()
  data.removeItem('wordleaf1')
  expect((await new ProgressStore(undefined, data).load()).goal).toBe(23)
})
test('offline assets, dictionary hosts and CSP stay aligned with Android', () => {
  const activity = readFileSync('android/src/com/wordleaf/study/MainActivity.java', 'utf8')
  const web = read('index.html')
  const policy = web.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1]
  expect(policy).toBeTruthy()
  expect(activity).toContain('"Content-Security-Policy", "' + policy + '"')
  for (const name of ['InkMist', 'dawn', 'day', 'dusk', 'night', 'covers']) {
    expect(activity).toContain('"' + name + '.webp"')
    expect(
      readFileSync('web/art/' + name + '.webp')
        .subarray(8, 12)
        .toString(),
    ).toBe('WEBP')
  }
  for (const book of books) expect(activity).toContain('"' + book.id + '.json"')
  for (const host of ['api.dictionaryapi.dev', 'api.mymemory.translated.net']) {
    expect(activity).toContain('origin(uri, "' + host + '")')
    expect(policy).toContain('https://' + host)
  }
  expect(policy).not.toContain("'unsafe-eval'")
})
