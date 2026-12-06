const ProgressBackup = (() => {
 const format = 'Wordleaf', version = 2, limit = 32 * 1024 * 1024;
 const error = '学习记录格式无效，未更改本机数据。';
 const plain = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
 const integer = (n, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= 0 && n <= max;
 const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
 const normalize = name => name.trim().toLowerCase().replace(/’/g, "'");
 const wordId = (key, name) => key.startsWith('api:') ? key : key.split('-')[0] + ':' + normalize(name);
 const textList = (value, max) => Array.isArray(value) && value.length <= max &&
  value.every(text => typeof text === 'string' && text.length <= 16384);

 function cleanWord(word, compact) {
  if (!plain(word) || typeof word.name !== 'string' || !word.name.trim() || word.name.length > 256) return null;
  if (!(compact && !own(word, 'trans')) && (!textList(word.trans, 512) || !word.trans.length)) return null;
  if (word.example !== undefined && !textList(word.example, 8)) return null;
  const result = {name: word.name};
  if (word.trans) result.trans = word.trans.slice();
  if (word.example) result.example = word.example.slice();
  for (const name of ['usphone', 'ukphone']) {
   if (typeof word[name] === 'string' && word[name].length <= 256) result[name] = word[name];
  }
  return result;
 }

 function clean(data, books, options = {}) {
  const {salvage = false, compact = false, clampCursors = true, source = books.map(b => b.id)} = options;
  const check = valid => { if (!valid && !salvage) throw Error(error); return valid; };
  if (!plain(data)) throw Error(error);
  const indexOf = i => integer(i, source.length - 1) ? books.findIndex(b => b.id === source[i]) : -1;
  const selected = indexOf(data.selected);
  const goal = integer(data.goal, 200) && data.goal > 0;
  check(selected >= 0 && goal);
  check(!own(data, 'catalogRevision') || [0, 1].includes(data.catalogRevision));
  const legacy = data.catalogRevision !== 1;
  const result = {selected: Math.max(selected, 0), goal: goal ? data.goal : 20,
   cursor: {}, days: {}, saved: {}, due: {}, fuzzy: {}};
  if (integer(data.revision)) result.revision = data.revision;
  result.catalogRevision = 1;

  function migration(book) {
   return legacy && typeof catalogMigration !== 'undefined' && catalogMigration[books[book].id];
  }

  function cursorIndex(book, index) {
   const changes = migration(book);
   if (!changes) return index;
   return index - Object.keys(changes.removed).filter(oldIndex => +oldIndex < index).length;
  }

  function map(field, convert, optional = false) {
   if (optional && !own(data, field)) return;
   if (!check(plain(data[field]))) return;
   for (const [key, value] of Object.entries(data[field])) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    const item = convert(key, value);
    if (!check(item)) continue;
    const [id, entry] = item;
    if (field === 'due' && result.due[id]?.at <= entry.at) continue;
    result[field][id] = entry;
   }
  }
  function reference(key, word, online = false) {
   if (typeof key !== 'string' || !word) return null;
   if (online && /^api:[a-z][a-z '-]{0,79}$/.test('api:' + normalize(word.name)) &&
       normalize(key) === 'api:' + normalize(word.name)) return normalize(key);
   const link = /^(0|[1-9]\d*)-(0|[1-9]\d*)$/.exec(key);
   if (!link) return null;
   const book = indexOf(+link[1]);
   const original = +link[2];
   if (book < 0 || !integer(original, 100000)) return null;
   const changes = migration(book);
   if (changes && own(changes.renamed, word.name)) word.name = changes.renamed[word.name];
   return book + '-' + (changes?.removed?.[original] ?? cursorIndex(book, original));
  }

  map('cursor', (key, n) => {
   const book = /^(0|[1-9]\d*)$/.test(key) ? indexOf(+key) : -1;
   if (book < 0 || !integer(n)) return null;
   const cursor = cursorIndex(book, n), total = books[book].total;
   return (clampCursors || cursor <= total) && [book, Math.min(cursor, total)];
  });
  map('days', (key, n) => /^\d{4}-\d\d-\d\d$/.test(key) && integer(n) && [key, n]);
  map('saved', (key, value) => {
   const word = cleanWord(value, false), ref = reference(key, word);
   return ref && [ref, word];
  }, true);
  map('due', (key, value) => {
   if (!plain(value) || !integer(value.interval, 90) || !integer(value.at, 8640000000000000)) return null;
   const word = cleanWord(value.word, compact), ref = reference(key, word, true);
   return ref && (!ref.startsWith('api:') || word.trans) && [ref, {interval: value.interval, at: value.at, word}];
  });
  map('fuzzy', (key, value) => {
   if (!plain(value)) return null;
   const word = cleanWord(value.word, compact), ref = reference(value.key, word, true);
   if (!ref || (ref.startsWith('api:') && !word.trans)) return null;
   const id = wordId(ref, word.name);
   return (key === id || /^w:/.test(key) || /^api:/.test(key) || /^\d+:/.test(key)) && [id, {key: ref, word}];
  }, true);
  return result;
 }

 function byteLength(text) {
  let bytes = 0;
  for (const character of text) {
   const code = character.codePointAt(0);
   bytes += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
   if (bytes > limit) break;
  }
  return bytes;
 }
 function encode(data, books) {
  const progress = clean(data, books, {compact: true});
  delete progress.revision;
  return JSON.stringify({format, version, exportedAt: new Date().toISOString(), books: books.map(b => b.id), progress});
 }
 function decode(text, books) {
  if (typeof text !== 'string' || text.length > limit || byteLength(text) > limit) throw Error('文件超过 32 MB 或无法读取。');
  let file;
  try { file = JSON.parse(text); } catch { throw Error('文件不是有效的 JSON。'); }
  if (file?.format !== format || ![1, version].includes(file.version)) throw Error('无法识别备份格式或版本。');
  if (!Array.isArray(file.books) || !file.books.length || new Set(file.books).size !== file.books.length ||
      !file.books.every(id => typeof id === 'string' && books.some(book => book.id === id))) throw Error('备份使用了未知词书。');
  if (typeof file.exportedAt !== 'string' || !Number.isFinite(Date.parse(file.exportedAt))) throw Error('备份时间无效。');
  return {date: file.exportedAt, progress: clean(file.progress, books, {source: file.books, compact: file.version === version})};
 }
 return {encode, decode, clean, normalize, wordId, byteLength, limit};
})();
