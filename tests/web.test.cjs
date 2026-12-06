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
