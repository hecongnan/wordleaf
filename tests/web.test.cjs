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
const empty = JSON.stringify({selected:0,goal:20,cursor:{},days:{},due:{},saved:{},fuzzy:{}});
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
  const native={readProgress(){return JSON.stringify(healthy)},saveProgress(text){this.raw=text;return true}};
  const state=ProgressState.load(books,storage,native);
  return JSON.stringify([state.selected,JSON.parse(storage.raw).selected,JSON.parse(native.raw).selected])
 })()`);
 assert.equal(restored, '[0,0,0]');
 assert.throws(() => run(`ProgressBackup.clean({...${empty},cursor:{0:999999}},books,{clampCursors:false})`), /格式无效/);
});

test('Android save must succeed before the WebView mirror changes', () => {
 const outcome = run(`(() => {
  const prior={... ${empty},revision:1};
  const next={...prior,goal:30,revision:2};
  const storage={raw:JSON.stringify(prior),setItem(key,value){this.raw=value}};
  const rejected=ProgressState.write(next,storage,{saveProgress:()=>false});
  const threw=ProgressState.write(next,storage,{saveProgress(){throw Error('disk write failed')}});
  const previousGoal=JSON.parse(storage.raw).goal;
  const committed=ProgressState.write(next,storage,{saveProgress:()=>true});
  const noStorage={setItem(){throw Error('quota')}};
  return JSON.stringify([rejected,threw,previousGoal,committed,JSON.parse(storage.raw).goal,
   ProgressState.write(next,noStorage,{saveProgress:()=>true}),ProgressState.write(next,noStorage)]);
 })()`);
 assert.deepEqual(JSON.parse(outcome), [false, false, 20, true, 30, true, false]);
});

test('backup size is measured in UTF-8 bytes at the 32 MiB limit', () => {
 const file = run(`ProgressBackup.encode(${empty},books)`);
 const limit = run('ProgressBackup.limit');
 assert.equal(limit, 32 * 1024 * 1024);
 const prefix = file.slice(0, -1) + ',"note":"';
 const tail = '"}';
 const remaining = limit - Buffer.byteLength(prefix + tail);
 context.largeBackup = prefix + '词'.repeat(Math.floor(remaining / 3)) + ' '.repeat(remaining % 3) + tail;
 try {
  assert.equal(run('ProgressBackup.byteLength(largeBackup)'), limit);
  assert.equal(run('ProgressBackup.decode(largeBackup,books).progress.goal'), 20);
  assert.throws(() => run('ProgressBackup.decode(largeBackup+" ",books)'), /超过 32 MB/);
 } finally {
  delete context.largeBackup;
 }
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

test('review plan uses local day boundaries and sorts the next review', () => {
 const result = run(`(() => {
  const now = new Date(2026, 11, 31, 23);
  const due = [48,24,23,23.5,22].map(hour=>({at:+new Date(2026,11,31,Math.floor(hour),hour%1*60)}));
  const {groups,next} = StudySchedule.plan(due,now);
  return [...groups.map(group=>group.length), next===due[3]];
 })()`);
 assert.deepEqual(Array.from(result), [2,1,1,1,true]);
});

test('dashboard reflects progress and exposes the correct study action', () => {
 const scope = vm.createContext({});
 for (const file of [...modules,'views','services','dashboard']) {
  vm.runInContext(fs.readFileSync(path.join(web,file+'.js'),'utf8'),scope);
 }
 assert.deepEqual(Array.from(vm.runInContext('[0,4,5,9,10,16,17,19,20,23].map(Dashboard.period)',scope)),
  ['night','night','dawn','dawn','day','day','dusk','dusk','night','night']);
 for(const [count,action] of [[0,'开始学习'],[1,'继续学习'],[2607,'重新学习']]){
  const html=vm.runInContext(`Dashboard.render({... ${empty},cursor:{0:${count}},days:{[ProgressState.dateKey()]:30}})`,scope);
  assert.ok(html.includes(action));
  assert.match(html,/aria-valuenow="100"/);
 }
});

test('revealing and revisiting never count a word twice, including prior groups', () => {
 const result=run(`(()=>{
  const st=${empty}, words=[{name:'one'},{name:'two'}];
  st.cursor[0]=1;
  const session=StudySession.create('learn',0,[{word:words[1],key:'0-1'}],1);
  const now=+new Date(2026,11,31,23,59,45);
  const step=()=>StudySession.advance(session,st,(_,word)=>word,now);
  session.marked.set(ProgressBackup.wordId('0-1',words[1].name),null);
  const changes=[step(),StudySession.previous(session,words),step(),step(),step(),step()];
  StudySession.previous(session,words);
  return [...changes,step(),st.cursor[0],st.days['2026-12-31'],st.due['0-1'].at-now,Object.keys(st.due).length];
 })()`);
 assert.deepEqual(Array.from(result),['revealed',true,'revisited','revealed','completed','end','revisited',2,1,60000,1]);
});

test('the original ink painting is the only bitmap background packaged for offline use', () => {
 const css = fs.readFileSync(path.join(web,'style.css'),'utf8');
 const assets = [...css.matchAll(/url\(([A-Za-z]+\.webp)\)/g)].map(match=>match[1]);
 const android = fs.readFileSync(path.join(web,'../android/src/com/wordleaf/study/MainActivity.java'),'utf8');
 assert.deepEqual(assets,['InkMist.webp']);
 assert.deepEqual(fs.readdirSync(web).filter(file=>file.endsWith('.webp')),assets);
 assert.ok(android.includes('"InkMist.webp"'));
 assert.equal(fs.readFileSync(path.join(web,'InkMist.webp')).toString('ascii',8,12),'WEBP');
});

function studyApp(initialDue = {}, {backup, write = () => true} = {}) {
 const day = '2026-01-02';
 const startedAt = Date.parse(day);
 let elapsed = 0;
 let timerId = 0;
 const timers = new Map();
 const nodes = new Map();
 let backupActions;
 const state = backup ? JSON.parse(run(`JSON.stringify(ProgressBackup.decode(${JSON.stringify(backup)},books).progress)`))
  : {...JSON.parse(empty), due: initialDue};
 const words = [{name: 'alpha', trans: ['甲']}, {name: 'beta', trans: ['乙']}];

 function node(tag) {
  const listeners = new Map();
  return {
   dataset: {}, isConnected: true, children: [], classList: {toggle() {}},
   addEventListener(type, handler) {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(handler);
   },
   async dispatch(type, event) {
    for (const handler of listeners.get(type) || []) await handler(event);
   },
   set textContent(text) { this.replaceChildren(text); },
   replaceChildren(...children) {
    for (const child of this.children) if (typeof child === 'object') child.isConnected = false;
    this.children = children;
   },
   append(...children) { this.children.push(...children); },
   prepend(child) { this.children.unshift(child); },
   contains(child) { return this.children.includes(child); },
   hasAttribute(name) { return name === 'data-undo-fuzzy' && 'undoFuzzy' in this.dataset; },
   closest(selector) { return selector === 'button' && tag === 'button' ? this : null; },
   focus() { document.activeElement = this; },
   showModal() { this.open = true; },
   after() {}, setAttribute() {}, removeAttribute() {}
  };
 }
 const document = Object.assign(node(), {
  body: node(),
  querySelector(selector) {
   if (!nodes.has(selector)) nodes.set(selector, node());
   return nodes.get(selector);
  },
  createElement: node,
  getElementById: () => ({textContent: JSON.stringify(words), remove() {}})
 });
 const app = vm.createContext({
  console, document, window: node(), location: {hash: backup ? '#fuzzy' : '#books'},
  matchMedia: () => ({matches: true, addEventListener() {}}),
  ProgressState: {load: () => state, dateKey: () => day, write},
  createBackupUI(actions) { backupActions = actions; return {}; },
  Date: class extends Date { static now() { return startedAt + elapsed; } },
  performance: {now: () => elapsed},
  setTimeout(fn, delay) {
   timers.set(++timerId, {fn, at: elapsed + delay});
   return timerId;
  },
  clearTimeout: id => timers.delete(id)
 });
 for (const name of ['catalog', 'backup', 'dictionary', 'views', 'study', 'services']) {
  vm.runInContext(fs.readFileSync(path.join(web, name + '.js'), 'utf8'), app);
 }
 // Keep session startup, keyboard handling, feedback timers and delegated clicks real.
 // Stub card rendering so the test needs no browser or DOM parser.
 const source = fs.readFileSync(path.join(web, 'app.js'), 'utf8');
 vm.runInContext(source.replace(/\}\)\(\);\s*$/, 'card=()=>{};\n})();'), app);
 const click = target => document.dispatch('click', {target});
 const press = key => document.querySelector('#dialog').dispatch('keydown', {key, preventDefault() {}});
 return {
  state, day, startedAt,
  view: () => document.querySelector('#view').innerHTML,
  replaceProgress: progress => backupActions.replaceProgress(progress),
  status: () => document.querySelector('#flash').children[0],
  start(mode) {
   const button = node('button');
   button.dataset.act = mode;
   return click(button);
  },
  press, click,
  undoButton: () => document.querySelector('#flash').children.find(child => child.type === 'button'),
  advance(ms, runTimers = true) {
   elapsed += ms;
   if (runTimers) for (const [id, timer] of timers) {
    if (timer.at <= elapsed) {
     timers.delete(id);
     timer.fn();
    }
   }
  },
  sheetFocused: () => document.activeElement === document.querySelector('#sheet')
 };
}

test('imported punctuation stays escaped in fuzzy row attributes and text', () => {
 const name = `rock "n" roll & it's music`;
 const key = '0-0';
 const id = '0:' + name;
 const progress = {...JSON.parse(empty), catalogRevision: 1,
  fuzzy: {[id]: {key, word: {name, trans: ['音乐']}}}};
 const backup = run(`ProgressBackup.encode(${JSON.stringify(progress)},books)`);
 const html = studyApp({}, {backup}).view();
 const escaped = 'rock &quot;n&quot; roll &amp; it&#39;s music';
 assert.ok(html.includes(`data-key="0-0" data-fuzzy-id="0:${escaped}"`));
 assert.ok(html.includes(`data-say="${escaped}" aria-label="朗读 ${escaped}"`));
 assert.ok(html.includes(`data-forget="0:${escaped}" aria-label="移除 ${escaped}"`));
 assert.ok(html.includes(`<b lang="en">${escaped}</b>`));
});

test('a rejected backup replacement preserves the prior state and its scheduled save', async () => {
 const attemptedGoals = [];
 const app = studyApp({}, {write(state) {
  attemptedGoals.push(state.goal);
  return state.goal === 20;
 }});
 await app.start('learn');
 await app.press('ArrowRight');
 await app.press('ArrowRight');
 assert.equal(app.state.cursor[0], 1);
 assert.equal(app.replaceProgress({...JSON.parse(empty), goal: 30}), false);
 assert.equal(app.status(), '未能保存本次学习记录，请导出备份。');
 app.advance(1200);
 assert.deepEqual(attemptedGoals, [30, 20]);
 assert.equal(app.state.cursor[0], 1);
});

const reviewRecord = (name, interval = 7) => ({word: {name}, interval, at: 1});
const dayMs = 86400000;

test('undo after advancing a new word keeps its normal schedule and learning progress', async () => {
 const app = studyApp();
 await app.start('learn');
 await app.press('m');
 await app.press('ArrowRight');
 await app.press('ArrowRight');
 assert.equal(app.state.due['0-0'].at, app.startedAt + 60000);

 app.advance(2999);
 await app.click(app.undoButton());
 assert.equal(app.state.due['0-0'].interval, 1);
 assert.equal(app.state.due['0-0'].at, app.startedAt + dayMs);
 assert.equal(app.state.cursor[0], 1);
 assert.equal(app.state.days[app.day], 1);
 assert.deepEqual(Object.keys(app.state.fuzzy), []);
});

test('undo after advancing a reviewed word schedules the next normal review', async () => {
 const app = studyApp({'0-0': reviewRecord('alpha'), '0-1': reviewRecord('beta')});
 await app.start('review');
 await app.press('m');
 await app.press('ArrowRight');
 await app.press('ArrowRight');
 assert.equal(app.state.due['0-0'].interval, 0);

 await app.click(app.undoButton());
 assert.equal(app.state.due['0-0'].interval, 14);
 assert.equal(app.state.due['0-0'].at, app.startedAt + 14 * dayMs);
 assert.equal(app.state.due['0-1'].at, 1);
 assert.deepEqual(app.state.cursor, {});
 assert.deepEqual(app.state.days, {});
 assert.deepEqual(Object.keys(app.state.fuzzy), []);
});

test('undo before advancing leaves the queue alone and the next step schedules normally', async () => {
 const app = studyApp();
 await app.start('learn');
 await app.press('m');
 await app.click(app.undoButton());
 assert.deepEqual(app.state.due, {});
 assert.deepEqual(app.state.cursor, {});

 await app.press('ArrowRight');
 await app.press('ArrowRight');
 assert.equal(app.state.due['0-0'].at, app.startedAt + dayMs);
 assert.equal(app.state.cursor[0], 1);
});

test('undo protects another word occupying the migrated destination or replacing the short record', async () => {
 const beta = reviewRecord('beta');
 const app = studyApp({'0-1': reviewRecord('alpha', 2), '0-0': beta});
 await app.start('review');
 await app.press('m');
 await app.press('ArrowRight');
 await app.press('ArrowRight');
 await app.click(app.undoButton());
 assert.equal(app.state.due['0-0'], beta);
 assert.equal(app.state.due['0-1'].word.name, 'alpha');
 assert.equal(app.state.due['0-1'].at, app.startedAt + 4 * dayMs);

 const moved = studyApp({'0-1': reviewRecord('alpha'), '0-2': reviewRecord('beta')});
 await moved.start('review');
 await moved.press('m');
 await moved.press('ArrowRight');
 await moved.press('ArrowRight');
 assert.equal(moved.state.due['0-1'], undefined);
 assert.equal(moved.state.due['0-0'].interval, 0);
 const replacement = reviewRecord('other', 0);
 moved.state.due['0-0'] = replacement;
 await moved.click(moved.undoButton());
 assert.equal(moved.state.due['0-0'], replacement);
 assert.equal(moved.state.due['0-1'], undefined);
 assert.deepEqual(Object.keys(moved.state.fuzzy), []);
});

test('study undo expires at three seconds even with focus or delayed timer delivery', async () => {
 const app = studyApp();
 await app.start('learn');
 await app.press('m');
 const undo = app.undoButton();
 undo.focus();
 app.advance(2999);
 assert.equal(app.undoButton(), undo);
 app.advance(1, false);
 await app.click(undo);
 assert.equal(Object.keys(app.state.fuzzy).length, 1);

 app.advance(0);
 assert.equal(app.undoButton(), undefined);
 assert.equal(app.sheetFocused(), true);
 await app.press('ArrowRight');
 await app.press('ArrowRight');
 assert.equal(app.state.due['0-0'].interval, 0);
});
