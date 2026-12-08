const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const web = path.join(__dirname, '..', 'web');
const modules = ['catalog', 'catalog-migration', 'backup', 'dictionary', 'state', 'study'];
const context = vm.createContext({console: {warn() {}}});
vm.runInContext(modules.map(name => fs.readFileSync(path.join(web, name + '.js'), 'utf8')).join('\n'), context);
const {books, catalogMigration} = vm.runInContext('({books,catalogMigration})', context);
const run = script => vm.runInContext(script, context);
const empty = '{selected:0,goal:20,cursor:{},days:{},due:{},saved:{},fuzzy:{}}';
const normalize = word => word.trim().toLowerCase().replace(/’/g, "'");

test('a marked word gets a short interval once and advances on subsequent reviews', () => {
 assert.deepEqual(Array.from(run('[StudySchedule.reviewInterval(7,true),StudySchedule.reviewInterval(0,false),StudySchedule.reviewInterval(1,false),StudySchedule.reviewInterval(64,false)]')), [0, 1, 2, 90]);
 assert.equal(run('ProgressBackup.wordId("0-2","same")===ProgressBackup.wordId("1-0","same")'), false);
});

test('Chinese and English colons, compound forms and HTML characters render safely', () => {
 assert.match(run('DictionaryText.definitionRows({online:true,trans:["A word: a phrase"]})'), /A word: a phrase/);
 assert.doesNotMatch(run('DictionaryText.definitionRows({trans:["n. example: 中文"]})'), /相关词/);
 assert.match(run('DictionaryText.definitionRows({trans:["v. 再做；make do：将就"]})'), /相关词.*make do/);
 assert.match(run('DictionaryText.definitionRows({trans:["<b>example</b>"]})'), /&lt;b&gt;example&lt;\/b&gt;/);
 assert.equal(run('ProgressBackup.normalize("  DON’T ")'), "don't");
 assert.equal(run('DictionaryText.translationPieces("汉".repeat(750)).length'), 5);
 assert.equal(run('DictionaryText.translationPieces("汉".repeat(751)).length'), 0);
});

test('malformed state cannot replace the healthy native copy', () => {
 const restored = run(`(() => {
  const healthy={...${empty},revision:1};
  const storage={raw:JSON.stringify({...${empty},selected:99,cursor:null,revision:99}),
   getItem(){return this.raw},setItem(key,text){this.raw=text}};
  const native={readProgress(){return JSON.stringify(healthy)},saveProgress(text){this.raw=text}};
  const state=ProgressState.load(books,storage,native);
  return JSON.stringify([state.selected,JSON.parse(storage.raw).selected,JSON.parse(native.raw).selected])
 })()`);
 assert.equal(restored, '[0,0,0]');
 assert.throws(() => run(`ProgressBackup.clean({...${empty},cursor:{0:999999}},books,{clampCursors:false})`), /格式无效/);
});

test('portable backups strip unknown properties and accept older and reordered directories', () => {
 const restored = run(`(() => {
  const progress={...${empty},selected:0,cursor:{0:4},saved:{'0-0':{name:'word',trans:['词'],extra:'discard'}}};
  progress.days=JSON.parse('{"__proto__":{"polluted":true},"2026-01-01":1}');
  const date=new Date().toISOString();
  const file={format:'Wordleaf',version:1,exportedAt:date,books:[books[1].id],progress};
  const backup=ProgressBackup.decode(JSON.stringify(file),books).progress;
  return JSON.stringify([backup.selected,backup.cursor[1],backup.saved['1-0'].extra??null,backup.days.polluted??null])
 })()`);
 assert.equal(restored, '[1,4,null,null]');
 assert.throws(() => run(`ProgressBackup.encode({...${empty},saved:{'0-0':{name:'word',trans:['词'],example:{0:'bad'}}}},books)`), /格式无效/);
 assert.throws(() => run(`ProgressBackup.encode({...${empty},saved:{'0-0':{name:'x'.repeat(257),trans:['词']}}},books)`), /格式无效/);
});

test('legacy duplicate and shifted entries preserve their headwords and move the cursor', () => {
 const changedBook = books.findIndex(book => book.id === 'XDF_CET6_Luan');
 const migration = catalogMigration[books[changedBook].id];
 const [oldIndex, index] = Object.entries(migration.removed)[0];
 const cards = JSON.parse(fs.readFileSync(path.join(web, books[changedBook].id + '.json')));
 const name = JSON.stringify(cards[index].name);
 const migrated = run(`(() => {
  const progress={...${empty},selected:${changedBook},cursor:{${changedBook}:${+oldIndex + 1}},
   due:{'${changedBook}-${oldIndex}':{at:100,interval:2,word:{name:${name},trans:['旧释义']}}}};
  const migrated=ProgressBackup.clean(progress,books);
  const current=ProgressBackup.decode(ProgressBackup.encode(migrated,books),books).progress;
  return JSON.stringify([current.cursor[${changedBook}],current.due['${changedBook}-${index}'].word.name])
 })()`);
 assert.deepEqual(JSON.parse(migrated), [Number(oldIndex), cards[index].name]);
});

test('catalog counts, unique heads and cleaned wordbook shapes', () => {
 let removed = 0;
 for (const book of books) {
  const cards = JSON.parse(fs.readFileSync(path.join(web, book.id + '.json')));
  assert.equal(cards.length, book.total, book.id);
  const changes = catalogMigration[book.id];
  removed += Object.keys(changes?.removed || {}).length;
  const heads = new Set();
  for (const card of cards) {
   assert.match(card.name, /^\(?[A-Za-z0-9][ A-Za-z0-9.’'\-/&(),!?éÉüèàêö:;·]*$/);
   assert.ok(!heads.has(normalize(card.name)), card.name);
   heads.add(normalize(card.name));
   assert.ok(card.trans.length && card.trans.every(text => typeof text === 'string' && text.trim()));
   if (card.example) assert.ok(card.example.every(text => typeof text === 'string' && !text.includes('COLLOINEXA')));
  }
 }
 assert.equal(removed, 119);
});

test('translationPieces preserves word boundaries and splitPosPrefix isolates POS labels', () => {
 const longEnglish = ('alpha '.repeat(74) + 'extraordinary ' + 'omega').trim();
 const pieces = Array.from(run(`DictionaryText.translationPieces(${JSON.stringify(longEnglish)})`));
 assert.equal(pieces.length, 2);
 assert.ok(pieces.every(piece => Buffer.byteLength(piece, 'utf8') <= 450));
 assert.equal(pieces.join(' '), longEnglish);
 assert.ok(pieces[0].endsWith('alpha'));
 assert.ok(pieces[1].startsWith('extraordinary'));
 assert.deepEqual(Array.from(run('DictionaryText.translationPieces("   ")')), []);
 const unbroken = 'a'.repeat(900);
 const unbrokenPieces = Array.from(run(`DictionaryText.translationPieces(${JSON.stringify(unbroken)})`));
 assert.equal(unbrokenPieces.length, 2);
 assert.equal(unbrokenPieces.join(''), unbroken);
 assert.deepEqual(JSON.parse(run('JSON.stringify(DictionaryText.splitPosPrefix("n. A small animal"))')), {prefix: 'n.', body: 'A small animal'});
 assert.deepEqual(JSON.parse(run('JSON.stringify(DictionaryText.splitPosPrefix("interj. Hello there"))')), {prefix: 'interj.', body: 'Hello there'});
 assert.deepEqual(JSON.parse(run('JSON.stringify(DictionaryText.splitPosPrefix("  A plain definition"))')), {prefix: '', body: 'A plain definition'});
 assert.deepEqual(JSON.parse(run('JSON.stringify(DictionaryText.splitPosPrefix("No. 1 choice"))')), {prefix: '', body: 'No. 1 choice'});
});

test('backup UI cleans malformed or expired undo snapshots and all web scripts parse cleanly', () => {
 for (const file of ['dictionary.js', 'views.js', 'backup-ui.js', 'app.js']) {
  assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join(web, file), 'utf8'), {filename: file}));
 }
 const uiContext = vm.createContext({console: {warn() {}}});
 vm.runInContext(['catalog', 'catalog-migration', 'backup', 'dictionary', 'state', 'views', 'backup-ui']
  .map(name => fs.readFileSync(path.join(web, name + '.js'), 'utf8')).join('\n'), uiContext);
 const probe = initialValue => {
  const store = new Map(initialValue === undefined ? [] : [['wordleaf-before-import', initialValue]]);
  uiContext.storage = {
   getItem: key => store.has(key) ? store.get(key) : null,
   setItem: (key, val) => store.set(key, String(val)),
   removeItem: key => store.delete(key)
  };
  vm.runInContext('createBackupUI({storage,dialog:{open:false},show(){},notify(){},clearToast(){},loadBook(){},lookupWord(){},render(){},getProgress(){},replaceProgress(){return true}})', uiContext);
  return store.has('wordleaf-before-import');
 };
 assert.equal(probe('{broken-json'), false);
 assert.equal(probe('null'), false);
 assert.equal(probe(JSON.stringify({exportedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString()})), false);
 assert.equal(probe(JSON.stringify({exportedAt: new Date().toISOString()})), true);
});

test('parseOnlineEntry parses dictionaryapi.dev v2 payloads safely and CSP/Android allowlist stay in sync', () => {
 const payload = [
  {
   word: 'hello',
   phonetics: [{text: ''}, {text: '/həˈloʊ/'}],
   meanings: [
    {
     partOfSpeech: 'noun',
     definitions: [
      {definition: 'An utterance of "hello"; a greeting.', example: 'She gave me a warm hello.'},
      {definition: 'An utterance of "hello"; a greeting.'}
     ]
    },
    {
     partOfSpeech: 'constructor',
     definitions: [{definition: 'Fallback without POS prefix.'}]
    }
   ]
  }
 ];
 const parsed = JSON.parse(run(`JSON.stringify(DictionaryText.parseOnlineEntry("hello", ${JSON.stringify(payload)}))`));
 assert.deepEqual(parsed, {
  name: 'hello',
  trans: ['n. An utterance of "hello"; a greeting.', 'Fallback without POS prefix.'],
  ukphone: 'həˈloʊ',
  online: true,
  example: ['She gave me a warm hello.', '']
 });
 assert.equal(run('DictionaryText.parseOnlineEntry("none", {title: "No Definitions Found"})'), null);
 assert.equal(run('DictionaryText.parseOnlineEntry("empty", [{meanings: []}])'), null);
 const indexHtml = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
 const mainActivity = fs.readFileSync(path.join(__dirname, '..', 'android', 'src', 'com', 'wordleaf', 'study', 'MainActivity.java'), 'utf8');
 assert.match(indexHtml, /https:\/\/api\.dictionaryapi\.dev/);
 assert.doesNotMatch(indexHtml, /freedictionaryapi\.com/);
 assert.match(mainActivity, /origin\(uri, "api\.dictionaryapi\.dev"\)/);
 assert.match(mainActivity, /\/api\/v2\/entries\/en\//);
 assert.doesNotMatch(mainActivity, /freedictionaryapi\.com/);
});
