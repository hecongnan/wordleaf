(() => {
const $=s=>document.querySelector(s);
const {esc,definitionRows,splitPosPrefix,translationPieces,hasChinese,parseOnlineEntry}=DictionaryText;
const {icon,btn,bookGrid,resultRow}=WordleafViews;
const {dateKey}=ProgressState;
const {normalize,wordId}=ProgressBackup;
const localApp=window.WordleafLocal;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const touchShelf=matchMedia('(hover:none), (pointer:coarse)');
let storage;
try{storage=window.localStorage}catch(error){console.warn('浏览器存储不可用',error)}
let st=ProgressState.load(books,storage,localApp);
function clearFeedback(node){
 if(!node)return;
 clearTimeout(node.feedbackTimer);
 node.feedbackTimer=0;
 node.feedbackDelay=0;
 node.replaceChildren();
}
function scheduleFeedbackDismiss(node,delay,strict=false){
 clearTimeout(node.feedbackTimer);
 node.feedbackDelay=delay;
 node.feedbackTimer=setTimeout(()=>{
  if(!node.isConnected)return;
  if(node.contains(document.activeElement)){
   if(!strict){node.feedbackTimer=0;return}
   $('#sheet')?.focus({preventScroll:true});
  }
  clearFeedback(node);
 },delay);
}
function feedback(node,text,undoId,onUndo,undoWindow){
 if(!node)return;
 if(!node.feedbackBound){
  node.feedbackBound=true;
  node.addEventListener('focusout',()=>{
   if(!node.feedbackDelay||node.feedbackTimer)return;
   setTimeout(()=>{
    if(node.isConnected&&node.feedbackDelay&&!node.feedbackTimer&&!node.contains(document.activeElement)){
     scheduleFeedbackDismiss(node,node.feedbackDelay);
    }
   },0);
  });
 }
 node.textContent=text;
 if(undoId||onUndo){
  const mark=document.createElement('span');
  mark.className='mark-burst';mark.setAttribute('aria-hidden','true');mark.textContent='✓';
  node.prepend(mark);
  const undo=document.createElement('button');
  undo.type='button';undo.textContent='撤销';
  if(onUndo)undo.onclick=onUndo;
  else{
   undo.dataset.undoFuzzy=undoId;undo.fuzzySnapshot=st.fuzzy;undo.dueSnapshot=st.due;
   if(undoWindow)undo.undoUntil=performance.now()+undoWindow;
  }
  node.append(' ',undo);
 }
 scheduleFeedbackDismiss(node,undoWindow??((undoId||onUndo)?8000:2600),!!undoWindow);
}
const notify=(text,id)=>feedback($('#flash')||$('dialog[open] .dialog-status')||$('#toast'),text,id);
let saveTimer;
function flushProgress(){
 if(!saveTimer)return true;
 clearTimeout(saveTimer);saveTimer=0;
 const saved=ProgressState.write(st,storage,localApp);
 if(!saved)notify('未能保存本次学习记录，请导出备份。');
 return saved;
}
function persist(immediate=false){
 if(localApp)st.revision=(st.revision||0)+1;
 if(!saveTimer)saveTimer=setTimeout(flushProgress,1200);
 return immediate?flushProgress():true;
}
window.addEventListener('pagehide',flushProgress);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)flushProgress();
 else if(!session&&['home','review'].includes(page))render();
});
const tabs={home:'学习总览',books:'单词书架',review:'复习计划',fuzzy:'模糊单词',search:'搜索单词'};
const daily=[
 ['embrace','ɪmˈbreɪs','v. 拥抱；欣然接受','Embrace the chance to learn something new.'],
 ['cultivate','ˈkʌltɪveɪt','v. 培养；耕作','Reading helps cultivate curiosity.'],
 ['explore','ɪkˈsplɔːr','v. 探索；探究','Explore one new idea each day.'],
 ['persist','pərˈsɪst','v. 坚持；持续','Small habits persist with practice.'],
 ['reflect','rɪˈflekt','v. 反思；反映','Take a moment to reflect on what you learned.'],
 ['adapt','əˈdæpt','v. 适应；改编','Plants adapt to changes in their environment.'],
 ['notice','ˈnoʊtɪs','v. 注意到；n. 通知','Did you notice how the light changed?'],
 ['connect','kəˈnekt','v. 连接；联系','Try to connect each new word with a familiar idea.']
];
const pick=()=>daily[Math.floor(Date.parse(dateKey())/86400000)%daily.length];
let page,session,loadId=0;
let searchText='',fuzzyLimit=20,searchTimer;
const onlineWords=new Map();
let pendingLookup;
function lookupWord(key,fallback){
 if(key.startsWith('api:')){
  const word=onlineWords.get(key)||fallback||st.fuzzy[key]?.word;
  return word&&{...word,online:true};
 }
 const [book,index]=key.split('-').map(Number);
 const words=cache[book],word=words?.[index];
 if(!fallback||word?.name===fallback.name)return word;
 return words?.find(item=>normalize(item.name)===normalize(fallback.name));
}
const link=(url,label)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
const privacy='点击「在线查词」会将英文拼写发送给 Free Dictionary API（dictionaryapi.dev）；点击「翻译释义」会将所选英文释义发送给 MyMemory。Android 点击「检查更新」后会访问 GitHub，确认下载时会从 GitHub 获取安装包。点击外链会打开对应网站。';
function dictionaryCredit(word){
 return '<small class="dict-credit">词条来自 '+link('https://dictionaryapi.dev/','Free Dictionary API')+' · '+link('https://en.wiktionary.org/wiki/'+encodeURIComponent(word.name),'Wiktionary')+' · CC BY-SA 3.0</small>'+btn('settings','联网说明','soft');
}
let pendingTranslation;
async function translateOnline(key,word,node){
 pendingTranslation?.abort();
 const controller=new AbortController();
 pendingTranslation=controller;
 const {prefix,body}=splitPosPrefix(word.trans[0]);
 const pieces=translationPieces(body);
 if(!pieces.length){node.textContent='这条释义太长，无法翻译。';return}
 node.disabled=true;node.textContent='正在翻译…';
 try{
  const translated=await Promise.all(pieces.map(async piece=>{
   const request=new AbortController(),abort=()=>request.abort();
   controller.signal.addEventListener('abort',abort,{once:true});
   const timeout=setTimeout(abort,6500);
   try{
    const params=new URLSearchParams({q:piece,langpair:'en|zh-CN'});
    const response=await fetch('https://api.mymemory.translated.net/get?'+params,{signal:request.signal,credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error('翻译请求失败');
    const data=await response.json(),text=data.responseData?.translatedText;
    if(Number(data.responseStatus)!==200||data.quotaFinished||typeof text!=='string')throw Error('未取得译文');
    return text.trim();
   }finally{clearTimeout(timeout);controller.signal.removeEventListener('abort',abort)}
  }));
  if(controller.signal.aborted||!node.isConnected)return;
  const gloss=translated.join('');
  if(!hasChinese(gloss))throw Error('未取得中文译文');
  const translatedGloss=(prefix?prefix+' ':'')+gloss+'（机译） · '+body;
  const updated={...word,trans:[translatedGloss,...word.trans.slice(1)]};
  onlineWords.set(key,updated);
  if(st.fuzzy[key]){st.fuzzy[key].word=updated;persist()}
  if(st.due[key]){st.due[key].word=updated;persist()}
  const row=node.closest('.result-row');
  row.querySelector('.short-gloss').textContent=updated.trans[0];
  renderResultDetails(row.querySelector('details'),key,updated);
 }catch(error){
  const aborted=controller.signal.aborted;
  if(!aborted)console.warn('机译请求失败',error.name);
  if(node.isConnected){node.disabled=false;node.textContent=aborted?'翻译释义':'重试翻译释义'}
 }finally{
  controller.abort();
  if(pendingTranslation===controller)pendingTranslation=null;
 }
}
async function lookupOnline(query,slot){
 const key='api:'+query;
 if(!slot?.isConnected)return;
 slot.dataset.query=query;slot.textContent='正在查询在线词典…';
 const controller=new AbortController();
 pendingLookup?.abort();pendingLookup=controller;
 const timeout=setTimeout(()=>{
  if(slot.isConnected&&!controller.signal.aborted)slot.innerHTML='在线查询超时。 '+btn('retryOnline','重试在线查询','outline');
  controller.abort();
 },8000);
 try{
  let word=lookupWord(key);
  if(!word){
   const response=await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(query),{signal:controller.signal,credentials:'omit',redirect:'error'});
   if(controller.signal.aborted||!slot.isConnected)return;
   if(response.status===404){slot.textContent='在线词典未收录这个词。';return}
   if(!response.ok)throw Error();
   const data=await response.json();
   if(controller.signal.aborted||!slot.isConnected)return;
   word=parseOnlineEntry(query,data);
   if(!word){slot.textContent='在线词典未收录这个词。';return}
   onlineWords.set(key,word);
  }
  if(!slot.isConnected||controller.signal.aborted)return;
  slot.innerHTML=resultRow(key,word,resultAction(key,word));
 }catch(error){if(slot.isConnected&&!controller.signal.aborted)slot.innerHTML='暂时无法连接在线词典。 '+btn('retryOnline','重试在线查询','outline')}
 finally{clearTimeout(timeout);if(pendingLookup===controller)pendingLookup=null}
}
function resultAction(key,word){
 const id=wordId(key,word.name);
 return st.fuzzy[id]?'<button disabled class="outline marked">✓ 已加入</button>':
  '<button class="outline" data-mark="'+esc(key)+'" aria-label="加入模糊词 '+esc(word.name)+'">＋ 模糊词</button>';
}
function renderResultDetails(details,key,word){
 const example=word.example;
 details.querySelector('.full-gloss').innerHTML=definitionRows(word)+
  (example?'<div class="result-example"><i lang="en">'+esc(example[0])+'</i><span>'+esc(example[1])+'</span></div>':'')+
  (key.startsWith('api:')?dictionaryCredit(word)+(!hasChinese(word.trans[0])?btn('translate','翻译释义','outline'):''):'');
}
document.addEventListener('toggle',async event=>{
 const details=event.target;
 if(!details.matches('.result-row details'))return;
 if(!details.open){if(details.querySelector('[data-act=translate]:disabled'))pendingTranslation?.abort();return}
 const row=details.parentElement,key=row.dataset.key;
 const saved=st.fuzzy[row.dataset.fuzzyId]?.word||st.saved[key];
 if(!key.startsWith('api:')&&!cache[Number(key.split('-')[0])]){
  try{await loadBook(Number(key.split('-')[0]))}catch(error){console.warn('词书加载失败',error)}
 }
 const word=lookupWord(key,saved)||saved;
 if(word?.trans&&details.isConnected&&details.open)renderResultDetails(details,key,word);
},true);
function syncResult(id){
 if(page!=='fuzzy'&&page!=='search'){render();return}
 if(page==='fuzzy'){
  const entries=Object.entries(st.fuzzy);
  if(!entries.length||$('.empty')){render();return}
  [...document.querySelectorAll('[data-fuzzy-id]')].find(row=>row.dataset.fuzzyId===id)?.remove();
  const toolbar=$('.fuzzy-toolbar span');
  if(toolbar)toolbar.textContent='共 '+entries.length+' 词';
  const rowList=$('#fuzzy-entries');
  const visible=entries.slice(0,fuzzyLimit);
  for(const [index,entry] of visible.entries()){
   const row=rowList.children[index];
   if(row?.dataset.fuzzyId===entry[0])continue;
   if(row)row.insertAdjacentHTML('beforebegin',fuzzyRow(entry));
   else rowList.insertAdjacentHTML('beforeend',fuzzyRow(entry));
  }
  while(rowList.children.length>fuzzyLimit)rowList.lastElementChild.remove();
  if(entries.length<=fuzzyLimit)$('[data-act=moreFuzzy]')?.remove();
  else if(!$('[data-act=moreFuzzy]'))rowList.insertAdjacentHTML('afterend',btn('moreFuzzy','显示更多','soft'));
  hydrateFuzzyGlosses(visible);
  return;
 }
 for(const row of document.querySelectorAll('.result-row')){
  const key=row.dataset.key,word={name:row.querySelector('summary b').textContent};
  if(wordId(key,word.name)!==id)continue;
  const button=row.querySelector('.result-actions button:last-child'),focused=document.activeElement===button;
  button.outerHTML=resultAction(key,word);
  if(focused)row.querySelector('.result-actions button:last-child').focus({preventScroll:true});
 }
}
let searchMatches=[],shownMatches=0,searchIndexes;
async function searchIndex(){
 if(!searchIndexes){
  searchIndexes=Promise.all(books.map(async (_,book)=>{
   try{
    const entries=await readBook(book);
    return entries.map(word=>({
     name:word.name,
     head:normalize(word.name),
     trans:[word.trans[0]],
     definitions:word.trans.join('\n').toLowerCase()
    }));
   }catch(error){console.warn('无法创建词书索引',error);return null}
  }));
 }
 const indexes=await searchIndexes;
 if(indexes.includes(null))searchIndexes=null;
 return indexes;
}
function appendMatches(list){
 const batch=searchMatches.slice(shownMatches,shownMatches+20);
 list.insertAdjacentHTML('beforeend',batch.map(({word,book,index})=>resultRow(book+'-'+index,word,resultAction(book+'-'+index,word))).join(''));
 shownMatches+=batch.length;
}
async function searchWords(){
 const input=$('#word-query'),results=$('#search-results');
 if(!input||!results)return;
 pendingLookup?.abort();
 const query=normalize(input.value);
 const english=/^[a-z][a-z '’-]{0,79}$/.test(query);
 if(!query){searchMatches=[];shownMatches=0;results.textContent='输入英文可查本地和在线词典，输入中文可搜本地释义。';return}
 if(!results.hasChildNodes())results.textContent='正在查词…';
 try{
  const dictionaries=await searchIndex();
  if(!results.isConnected||location.hash!=='#search'||normalize(input.value)!==query)return;
  const hits=new Map();
  for(const [book,words] of dictionaries.entries()){
   if(!words)continue;
   for(const [index,word] of words.entries()){
    const name=word.head;
    const rank=name===query?0:name.startsWith(query)?1:name.includes(query)?2:word.definitions.includes(query)?3:4;
    if(rank===4||hits.has(name)&&hits.get(name).rank<=rank)continue;
    hits.set(name,{word,book,index,rank});
   }
  }
  const ranks=[[],[],[],[]];
  for(const hit of hits.values())ranks[hit.rank].push(hit);
  searchMatches=ranks.flat();shownMatches=0;
  results.innerHTML='<div id="local-matches"></div>';
  appendMatches($('#local-matches'));
  if(shownMatches<searchMatches.length)results.insertAdjacentHTML('beforeend',btn('moreWords','显示更多','soft'));
  if(english){
   const slot=document.createElement('div');slot.className='online-match';results.prepend(slot);
   slot.dataset.query=query;slot.innerHTML=btn('retryOnline','在线查词','outline')+btn('settings','联网说明','soft');
  }
  if(!searchMatches.length)$('#local-matches').textContent='本地词书没有匹配的单词。';
  if(dictionaries.includes(null)){
   results.insertAdjacentHTML('beforeend','<p>部分本地词书加载失败。 '+btn('retrySearch','重试','outline')+'</p>');
  }
 }catch(error){
  console.warn('无法显示查词结果',error);
  if(results.isConnected&&location.hash==='#search'&&normalize(input.value)===query)
   results.innerHTML='词书加载失败。 '+btn('retrySearch','重试','outline');
 }
}
document.addEventListener('input',event=>{
 if(event.target.id!=='word-query')return;
 searchText=event.target.value;pendingLookup?.abort();pendingTranslation?.abort();
 const online=$('.online-match');if(online)online.remove();clearTimeout(searchTimer);
 searchTimer=setTimeout(searchWords,350);
});
const menu=$('#mobile-menu'),menuButton=$('#open-menu'),mainNav=$('nav');
const compactMenu=matchMedia('(max-width:780px), (pointer:coarse) and (max-width:960px)');
menuButton.innerHTML=icon('menu')+' 菜单';
function placeNavigation(){
 if(compactMenu.matches){menu.append(mainNav,$('#settings-entry'))}
 else{
  if(menu.open)menu.close();
  menuButton.after(mainNav,$('#settings-entry'));
 }
}
placeNavigation();compactMenu.addEventListener('change',()=>{placeNavigation();if(page==='home'&&!session)render()});
menuButton.addEventListener('click',()=>{
 menu.showModal();menuButton.setAttribute('aria-expanded','true');
 document.body.classList.add('menu-open');
 (mainNav.querySelector('[aria-current="page"]')||$('#close-menu')).focus();
});
$('#close-menu').addEventListener('click',()=>menu.close());
menu.addEventListener('click',event=>{
 if(event.target.closest('nav a')){menu.close();return}
 if(event.target!==menu)return;
 const bounds=menu.getBoundingClientRect();
 if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)menu.close();
});
menu.addEventListener('close',()=>{
 menuButton.setAttribute('aria-expanded','false');document.body.classList.remove('menu-open');
 if(compactMenu.matches&&!document.querySelector('dialog[open]'))menuButton.focus();
});
function renderNavigation(){
 $('nav').innerHTML=Object.entries(tabs).map(([k,v])=>'<a href="#'+k+'" '+(page===k?'class="active" aria-current="page"':'')+'>'+icon(k)+v+'</a>').join('');
 $('#crumb').innerHTML=icon('book')+' 学习空间 <span aria-hidden="true">/</span> '+tabs[page];
}
let reviewTimer,reviewGroups;
const timeFormat=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const dayFormat=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric'});
function reviewRows(entries,group){
 return entries.map(e=>'<li><b lang="en">'+esc(e.word.name)+'</b><small>'+(group===3?dayFormat.format(e.at)+' ':'')+(group===0?'待复习':timeFormat.format(e.at))+'</small></li>').join('');
}
function reviewPlan(){
 const now=new Date(),tomorrow=new Date(now),afterTomorrow=new Date(now);
 tomorrow.setHours(24,0,0,0);afterTomorrow.setHours(48,0,0,0);
 const groups=[[],[],[],[]],labels=['现在可复习','今天稍后','明天','更晚'];
 const ordered=Object.values(st.due).sort((a,b)=>a.at-b.at);
 for(const entry of ordered){
  const group=entry.at<=now?0:entry.at<tomorrow?1:entry.at<afterTomorrow?2:3;
  groups[group].push(entry);
 }
 const time=at=>timeFormat.format(at);
 const date=at=>dayFormat.format(at);
 reviewGroups=groups;
 const next=ordered[groups[0].length];
 const count=groups[0].length;
 const headline=count?'现在可复习 '+count+' 词':next?'当前已复习完毕':'还没有复习计划';
 let html='<section class="item"><h2>'+headline+'</h2>';
 if(count)html+=btn('review','开始复习');
 else if(next)html+='<p>下一次复习 · '+(next.at<tomorrow?'今天':next.at<afterTomorrow?'明天':date(next.at))+' '+time(next.at)+'</p>';
 else html+='<p>学完一个新词后，这里会显示它的复习时间。</p>'+btn('learn','去学新词');
 html+='</section>';
 groups.forEach((entries,i)=>{
  if(!entries.length)return;
  const shown=i===0?20:0;
  html+='<details class="item review-group" data-review-group="'+i+'"'+(i===0?' open':'')+'><summary>'+labels[i]+' · '+entries.length+' 词</summary><ul>'+
   reviewRows(entries.slice(0,shown),i)+'</ul>'+(entries.length>shown?btn('moreReview','显示更多','soft'):'')+'</details>';
 });
 if(next)reviewTimer=setTimeout(()=>{if(location.hash==='#review'&&!session)render()},Math.max(100,Math.min(next.at,tomorrow.getTime())-Date.now()+50));
 return html;
}
let dayTimer;
function render(){
 clearTimeout(reviewTimer);clearTimeout(dayTimer);
 if(location.hash==='#study')return;
 if(location.hash==='#saved')history.replaceState(null,'','#fuzzy');
 page=location.hash.slice(1);if(!Object.prototype.hasOwnProperty.call(tabs,page)){page='home';if(location.hash)history.replaceState(null,'','#home')}
 document.title='词叶 Wordleaf · '+tabs[page];
 if(page==='home'||page==='review'){
  const midnight=new Date();midnight.setHours(24,0,0,0);
  dayTimer=setTimeout(()=>{if(!session)render()},midnight-Date.now()+25);
 }
 renderNavigation();$('#date').innerHTML=icon('date')+new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'});
 const b=books[st.selected],w=pick(),done=st.days[dateKey()]||0,due=page==='home'?Object.values(st.due).filter(v=>v.at<=Date.now()).length:0;
 let html='<h1>'+tabs[page]+'</h1>';
 if(page==='home'){
 const completed=st.cursor[st.selected]||0, percent=Math.min(100,Math.round(done/st.goal*100));
 html=`<div class="mast"><h1>学习空间</h1>${'<a class="soft" href="#search">搜索单词</a>'}</div>
 <div class="mobile-goal"><div><span>今日新学 <strong>${done} / ${st.goal}</strong></span>${btn('goal','调整目标','soft')}</div><progress aria-label="每日目标完成进度" max="${st.goal}" value="${Math.min(done,st.goal)}"></progress></div>
 <article class="feature" style="--binding:${b.binding}">
  <div class="featurecopy"><span class="featurelabel">${icon('book')} 当前词书</span><h2>${b.name}</h2>
  <p>已学 ${completed.toLocaleString()} / ${b.total.toLocaleString()} 词</p>
  <div class="featureactions">${btn(completed>=b.total?'restart':'learn',icon('play')+(completed>=b.total?'重新学习':completed?'继续学习':'开始学习'))}<a class="swap" href="#books">切换词书</a></div></div>
  <div class="bookstage" aria-hidden="true"><div class="orbit"></div><div class="physicalbook"><div class="jacket"><small>Wordleaf</small><strong>${b.level}</strong><em>${b.englishTitle}</em><i class="jacketart"></i><span>${b.name}</span></div></div></div>
 </article>
 <div class="mobile-shortcuts"><p>累计学习 <strong>${Object.values(st.cursor).reduce((sum,count)=>sum+count,0)} 词</strong></p><a href="#review">待复习 <strong>${due} 词 ›</strong></a><a href="#fuzzy">我的模糊词 <strong>${Object.keys(st.fuzzy).length} 词 ›</strong></a></div>
 <section class="spread"><div class="dailyplan"><div class="row"><h2>今日学习</h2>${btn('goal',icon('settings')+' 调整目标','soft')}</div>
 <div class="planbody"><div class="meter" role="progressbar" aria-label="每日目标完成进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" style="--fill:${percent}%"><strong>${percent}<small>%</small></strong></div><div class="counts">
 <div><strong>${done}<small> / ${st.goal}</small></strong><span>今日新学</span></div>
 <a href="#review"><strong>${due}</strong><span>待复习</span></a>
 <div><strong>${Object.values(st.cursor).reduce((a,b)=>a+b,0)}</strong><span>累计学习</span></div></div></div></div>
 <article class="dailyquote"><div class="row"><span class="label">${icon('sun')} 每日一词</span>${btn('dailySound',icon('sound'),'iconbtn')}</div>
 <div class="quotehead"><h2 lang="en">${w[0]}</h2><small>/${w[1]}/</small></div><p>${w[2]}</p><footer lang="en">${w[3]}</footer></article></section>
 ${compactMenu.matches?'':'<div class="row sectionhead"><h2>单词书架</h2><a class="soft" href="#books">查看全部</a></div>'+bookGrid(st.cursor)}<div class="backup-entry">${btn('backup','学习记录备份','outline')}</div>`;
 }else if(page==='books'){html+='<p class="intro">'+(touchShelf.matches?'点击词书查看介绍与学习进度。':'翻开封面，查看词书介绍与学习进度。')+'</p>'+bookGrid(st.cursor)+'<a class="source" href="https://github.com/RealKai42/qwerty-learner/tree/master/public/dicts" target="_blank" rel="noopener noreferrer">词库来源 · Qwerty Learner</a><a class="source" href="https://github.com/KyleBing/english-vocabulary" target="_blank" rel="noopener noreferrer">双语例句 · English Vocabulary</a><a class="source" href="https://github.com/hecongnan/wordleaf/blob/main/web/XDF_CET6_Luan.json" target="_blank" rel="noopener noreferrer">新东方六级乱序版 · 收录词表</a><a class="source" href="https://github.com/RealKai42/qwerty-learner/blob/master/public/dicts/hongbaoshu-2026.json" target="_blank" rel="noopener noreferrer">2026 考研红宝书 · 词表来源</a>'}
 else if(page==='review'){html+=reviewPlan()}
 else if(page==='search'){
  html+='<label class="word-search"><span>英文或中文释义</span><input type="search" id="word-query" value="'+esc(searchText)+'" placeholder="搜索单词或中文释义"></label><div id="search-results" aria-live="polite"></div>';
 }else if(page==='fuzzy'){
  const entries=Object.entries(st.fuzzy);
  html+='<div class="fuzzy-toolbar"><span>共 '+entries.length+' 词</span>'+(entries.length?btn('fuzzy',icon('play')+' 开始背诵'):'')+'</div>';
  html+='<div id="fuzzy-entries">'+entries.slice(0,fuzzyLimit).map(fuzzyRow).join('')+'</div>';
  if(!entries.length)html+='<p class="item empty">从背词工具栏或<a href="#search">搜索结果</a>加入模糊词。</p>';
  if(entries.length>fuzzyLimit)html+=btn('moreFuzzy','显示更多','soft');
  if(Object.keys(st.saved).length)html+=btn('legacySaved','查看历史收藏','outline');
 }
 document.body.dataset.page=page;$('#view').innerHTML=html;if(page==='search'){searchWords();$('#word-query').focus()}if(page==='fuzzy')hydrateFuzzyGlosses(Object.entries(st.fuzzy).slice(0,fuzzyLimit));const sp=$('[data-act="dailySound"]');if(sp)sp.setAttribute('aria-label','朗读每日一词');
}
const dialog=$('#dialog');
function show(body){
 clearFeedback($('.dialog-status'));
 $('#panel').innerHTML=body;
 const title=$('#panel h2');
 if(title){title.id='panel-title';dialog.setAttribute('aria-labelledby',title.id)}
 else dialog.removeAttribute('aria-labelledby');
 if(!dialog.open)dialog.showModal();
}
function fuzzyRow([id,{key,word}]){
 const resolved=lookupWord(key,word)||word;
 return resultRow(key,{...resolved,trans:resolved.trans||['展开查看释义']},
  '<button class="outline" data-forget="'+esc(id)+'" aria-label="移除 '+esc(word.name)+'">移除</button>',id);
}
function fillFuzzyGlosses(book){
 if(page!=='fuzzy')return;
 const list=$('#fuzzy-entries');
 if(!list?.isConnected)return;
 for(const row of list.querySelectorAll('.result-row')){
  const id=row.dataset.fuzzyId,entry=id&&st.fuzzy[id];
  if(!entry||entry.key.startsWith('api:'))continue;
  if(book!==undefined&&Number(entry.key.split('-')[0])!==book)continue;
  const gloss=lookupWord(entry.key,entry.word)?.trans?.[0];
  const target=row.querySelector('.short-gloss');
  if(gloss&&target)target.textContent=gloss;
 }
}
function hydrateFuzzyGlosses(entries){
 const ids=new Set();
 for(const [,{key,word}] of entries){
  if(key.startsWith('api:')||word.trans)continue;
  const book=Number(key.split('-')[0]);
  if(Number.isInteger(book)&&books[book]&&!cache[book])ids.add(book);
 }
 for(const book of ids){
  loadBook(book).then(()=>fillFuzzyGlosses(book),error=>console.warn('模糊词词书加载失败',error));
 }
}
const cache={},pendingBooks=new Map();
async function readBook(book){
 if(cache[book])return cache[book];
 let task=pendingBooks.get(book);
 if(!task){
  const id=books[book].id;
  task=(async()=>{
   const embedded=document.getElementById('dict-'+id);
   if(embedded)return JSON.parse(embedded.textContent);
   const response=await fetch(id+'.json');
   if(!response.ok)throw Error('词书加载失败');
   return response.json();
  })();
  pendingBooks.set(book,task);
 }
 try{return await task}
 finally{if(pendingBooks.get(book)===task)pendingBooks.delete(book)}
}
async function loadBook(book){
 const words=await readBook(book);
 cache[book]=words;
 document.getElementById('dict-'+books[book].id)?.remove();
 return words;
}
function leave(){
 if(location.hash==='#study'){flushProgress();history.back();}
 else dialog.close();
}
$('.close').addEventListener('click',leave);
dialog.addEventListener('cancel',e=>{if(session){e.preventDefault();leave()}});
dialog.addEventListener('close',()=>{
 if(dialog.open)return;
 loadId++;session=null;
 dialog.classList.remove('focus-mode');dialog.setAttribute('aria-label','学习操作');
 document.body.classList.remove('studying');
});
dialog.addEventListener('click',event=>{
 if(event.target!==dialog||session)return;
 const bounds=dialog.getBoundingClientRect();
 if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();
});
async function start(mode){
 const token=++loadId,book=st.selected;
 show('<p role="status">正在打开词书…</p>');
 try{
  let entries;
  if(mode==='learn'){
   const words=await loadBook(book),pos=st.cursor[book]||0,remaining=st.goal-(st.days[dateKey()]||0);
   entries=words.slice(pos,pos+(remaining>0?remaining:st.goal)).map((word,n)=>({word,key:book+'-'+(pos+n)}))
  }else{
   entries=mode==='fuzzy'?Object.values(st.fuzzy):Object.entries(st.due).filter(([,v])=>v.at<=Date.now()).map(([key,v])=>({key,word:v.word}));
   const ids=new Set(entries.filter(e=>!e.key.startsWith('api:')).map(e=>Number(e.key.split('-')[0])));
   await Promise.all([...ids].map(id=>loadBook(id).catch(error=>console.warn('复习词书加载失败',error))));
   const pending=entries.length;
   entries=entries.map(resolveEntry).filter(e=>e.word.trans);
   if(!entries.length&&pending)throw Error('无法加载待复习词条的释义');
  }
  if(token!==loadId||!dialog.open)return;
  const startIndex=mode==='learn'?Math.min(st.cursor[book]||0,cache[book].length):0;
  session={mode,book,entries,startIndex,historyCount:0,pos:0,completed:0,reveal:false,marked:new Map()};
  location.hash='study';card()
 }catch(error){
  console.warn('无法启动背词',error);
  if(token===loadId)show('<h2>词书加载失败</h2><p>请检查连接后重试。</p><div class="actions">'+btn(mode,'重新加载')+'</div>');
 }
}
function resolveEntry(entry){
 const word=lookupWord(entry.key,entry.word)||entry.word;
 if(entry.key.startsWith('api:'))return {...entry,word};
 const [book,index]=entry.key.split('-').map(Number),words=cache[book];
 const target=words?.[index]===word?index:words?.indexOf(word);
 return {word,key:target>=0?book+'-'+target:entry.key,originalKey:entry.key};
}
function brief(key,word){
 if(key.startsWith('api:')||lookupWord(key)?.name!==word.name)return {name:word.name,trans:word.trans,example:word.example,ukphone:word.ukphone,usphone:word.usphone};
 return {name:word.name};
}
function card(direction=1){
 const s=session,entry=s.entries[s.pos];
 dialog.classList.toggle('focus-mode',!!entry);document.body.classList.toggle('studying',!!entry);
 const canGoBack=s.pos>0||s.startIndex>0;
 if(!entry){
  show('<h2>'+(s.entries.length>s.historyCount?'本组背诵完成':'当前没有待背词条')+'</h2><p>共完成 '+(s.pos-s.historyCount)+' 个词条。</p><div class="actions">'+(s.mode==='learn' && st.cursor[s.book]<cache[s.book].length?btn('continueGroup','继续背诵'):'')+(canGoBack?btn('previous','上一个单词','outline'):'')+btn('return','返回'+(s.mode==='fuzzy'?'模糊单词':'学习空间'))+'</div>');return
 }
 const w=entry.word,phonetic=w.usphone||w.ukphone;
 let sheet=$('#sheet');
 if(!sheet){
  show('<div class="study-tools"><button class="outline" data-act="return">退出</button><span id="study-progress"></span>'+
   '<button class="iconbtn" data-act="studySound" aria-label="朗读当前单词" aria-keyshortcuts="S V">'+icon('sound')+'</button>'+
   '<button class="outline" data-act="toggleFuzzy" aria-keyshortcuts="M"></button></div>'+
   '<button id="sheet" aria-describedby="study-hint"></button><span id="study-hint" class="sr-only"></span><span id="study-live" class="sr-only" aria-live="polite"></span>'+
   '<button class="previous-word" data-act="previous" aria-keyshortcuts="ArrowLeft">‹ 上一个单词</button><span id="flash" role="status"></span>');
  dialog.setAttribute('aria-label','背词');
  sheet=$('#sheet');sheet.focus({preventScroll:true})
 }
 $('.previous-word').disabled=!canGoBack;
 $('#study-progress').textContent=Math.max(1,s.pos-s.historyCount+1)+' / '+Math.max(1,s.entries.length-s.historyCount);
 updateFuzzyButton(entry);

 const moving=!reducedMotion.matches && typeof sheet.animate==='function';
 const sameWord=sheet.dataset.key===entry.key;
 let reading=sheet.querySelector('.reading');
 if(!sameWord){
  reading=document.createElement('span');reading.className='reading';
  reading.innerHTML='<strong class="focus-word" lang="en">'+esc(w.name)+'</strong>';
  sheet.replaceChildren(reading);sheet.dataset.key=entry.key;sheet.scrollTop=0;
  if(moving && direction)reading.animate([{opacity:0,transform:'translateX('+direction*9+'px)'},{opacity:1,transform:'none'}],
   {duration:175,easing:'cubic-bezier(.2,.75,.3,1)'})
 }
 const title=reading.firstElementChild;
 const oldTop=moving&&sameWord?title.getBoundingClientRect().top:0;
 const details=reading.querySelector('.word-details');
 if(s.reveal && !details){
  const content=document.createElement('span');content.className='word-details';
  content.innerHTML=(phonetic?'<span class="phonetic">/'+esc(phonetic)+'/</span>':'')+
   '<span class="definition">'+definitionRows(w)+'</span>'+
   (w.example?'<span class="example"><span lang="en">'+esc(w.example[0])+'</span><span>'+esc(w.example[1])+'</span></span>':'');
  reading.append(content);
  if(moving)content.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'})
 }else if(!s.reveal && details){details.remove()}
 if(moving && sameWord){
  title.getAnimations().forEach(animation=>animation.cancel());
  const offset=oldTop-title.getBoundingClientRect().top;
  if(offset)title.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],
   {duration:205,easing:'cubic-bezier(.2,.75,.3,1)'})
 }
 $('#study-hint').textContent=s.reveal?'下一词':'查看释义';
 if(s.reveal&&sameWord&&!details)speakableStatus(w);
}
function speakableStatus(word){
 $('#study-live').textContent=word.trans.join('；');
}
function flash(text,id){feedback($('#flash'),text,id,undefined,id?3000:undefined)}
function updateFuzzyButton(entry){
 const button=$('[data-act=toggleFuzzy]');
 if(!button)return;
 const marked=!!st.fuzzy[wordId(entry.key,entry.word.name)];
 button.textContent=marked?'已掌握 · 移除':'标为模糊';
}
function markFuzzy(key,word){
 const id=wordId(key,word.name),tell=session?flash:notify;
 if(st.fuzzy[id])return;
 st.fuzzy[id]={key,word:brief(key,word)};
 if(session){
  session.marked.set(id,null);
  updateFuzzyButton({key,word});
 }else syncResult(id);
 persist();
 tell('已加入模糊单词 · '+word.name,id);
}
function toggleFuzzy(){
 const entry=session?.entries[session.pos];
 if(!entry)return;
 const id=wordId(entry.key,entry.word.name);
 if(st.fuzzy[id])removeFuzzy(id);
 else markFuzzy(entry.key,entry.word);
}
function step(){
 const s=session,e=s?.entries[s.pos];if(!e)return;
 if(!s.reveal){s.reveal=true;card();return}
 if(s.pos===s.completed){
  const current=st.due[e.key];
  const moved=e.originalKey&&e.originalKey!==e.key;
  const original=moved?st.due[e.originalKey]:null;
  const sameWord=record=>record&&normalize(record.word.name)===normalize(e.word.name);
  const previous=sameWord(current)?current:sameWord(original)?original:null;
  // During catalog migration the destination can still belong to another word.
  const key=moved&&current&&!sameWord(current)?e.originalKey:e.key;
  if(!moved||!st.due[key]||sameWord(st.due[key])){
   if(key!==e.originalKey&&sameWord(original))delete st.due[e.originalKey];
   const now=Date.now(),interval=StudySchedule.reviewInterval(previous?.interval,false);
   const normal={word:brief(key,e.word),interval,at:now+interval*86400000};
   const id=wordId(e.key,e.word.name);
   if(s.marked.has(id)){
    const short={...normal,interval:0,at:now+60000};
    st.due[key]=short;
    s.marked.set(id,{key,short,normal});
   }else st.due[key]=normal;
  }
  if(s.mode==='learn'){
   st.cursor[s.book]=(st.cursor[s.book]||0)+1;
   const today=dateKey();
   st.days[today]=Math.min(Number.MAX_SAFE_INTEGER,(st.days[today]||0)+1);
  }
  persist();
 }
 s.pos++;s.completed=Math.max(s.completed,s.pos);s.reveal=false;card();
}
function previousWord(){
 if(!session)return;
 const s=session;
 if(s.pos===0){
  if(!s.startIndex)return;
  const index=--s.startIndex;
  s.entries.unshift({key:s.book+'-'+index,word:cache[s.book][index]});
  s.historyCount++;
  s.completed++;
 }else{s.pos--}
 s.reveal=true;card(-1);$('#sheet').focus({preventScroll:true})
}
dialog.addEventListener('click',event=>{
 if(event.target.closest('[data-act="previous"]')){previousWord();return}
 if(event.target.closest('[data-act="return"]')){leave();return}
 if(event.target.closest('#sheet')&&session&&!window.getSelection()?.toString())step();
});
dialog.addEventListener('keydown',event=>{
 if(!session||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.repeat)return;
 if(event.key==='ArrowLeft'){event.preventDefault();previousWord();return}
 const entry=session.entries[session.pos];
 if(!entry)return;
 const action=event.key.toLowerCase();
 if(action==='m'){event.preventDefault();toggleFuzzy()}
 if(action==='s'||action==='v'){event.preventDefault();speak(entry.word.name)}
 if(action==='arrowright'||(action===' '&&!event.target.closest('button'))){event.preventDefault();step()}
});
let speakId=0;
function refreshVoices(){
 return window.speechSynthesis?speechSynthesis.getVoices():[];
}
if(window.speechSynthesis){
 refreshVoices();
 speechSynthesis.addEventListener?.('voiceschanged',refreshVoices);
}
function waitForVoices(timeoutMs=700){
 const current=refreshVoices();
 if(current.length)return Promise.resolve(current);
 return new Promise(resolve=>{
  let settled=false;
  const finish=()=>{
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   speechSynthesis.removeEventListener?.('voiceschanged',onChange);
   resolve(refreshVoices());
  };
  const onChange=()=>{if(refreshVoices().length)finish()};
  const timer=setTimeout(finish,timeoutMs);
  speechSynthesis.addEventListener?.('voiceschanged',onChange);
  if(refreshVoices().length)finish();
 });
}
async function speak(text){
 if(localApp?.speak?.(text))return;
 if(!window.speechSynthesis){notify('此浏览器未提供语音朗读');return}
 const token=++speakId;
 let voices=refreshVoices();
 if(!voices.length)voices=await waitForVoices(700);
 if(token!==speakId)return;
 const voice=voices.find(item=>item.localService&&/^en[-_]/i.test(item.lang));
 if(!voice){notify('当前设备没有可用的离线英语语音');return}
 const utterance=new SpeechSynthesisUtterance(text);
 utterance.voice=voice;
 utterance.lang=voice.lang;
 utterance.onerror=event=>{if(!['interrupted','canceled'].includes(event.error))notify('当前设备无法播放英语语音')};
 speechSynthesis.cancel();speechSynthesis.speak(utterance);
}
const bookInfo=$('#book-info');
function openBookInfo(index){
 const {name,total,description}=books[index],learned=st.cursor[index]||0;
 $('#book-info-title').textContent=name;
 $('#book-info-description').textContent=description;
 $('#book-info-progress').textContent='已学 '+learned.toLocaleString()+' / '+total.toLocaleString()+' 词';
 const launch=$('#book-info-start');
 launch.dataset.studyBook=index;launch.textContent=learned>=total?'重新背诵':learned?'继续背诵':'开始背诵';
 bookInfo.showModal();
}
$('#book-info-close').addEventListener('click',()=>bookInfo.close());
bookInfo.addEventListener('click',event=>{
 if(event.target!==bookInfo)return;
 const r=bookInfo.getBoundingClientRect();
 if(event.clientY<r.top||event.clientY>r.bottom||event.clientX<r.left||event.clientX>r.right)bookInfo.close();
});
function removeFuzzy(id){
 const entry=st.fuzzy[id];if(!entry)return;
 const position=Object.keys(st.fuzzy).indexOf(id);
 delete st.fuzzy[id];persist();
 if(session){session.marked.delete(id);updateFuzzyButton(session.entries[session.pos]);flash('已移除 '+entry.word.name);return}
 syncResult(id);
 const records=st.fuzzy;
 feedback($('#toast'),'已移除 '+entry.word.name,null,()=>{
  if(st.fuzzy===records&&!st.fuzzy[id]){
   const entries=Object.entries(st.fuzzy);
   entries.splice(position,0,[id,entry]);
   for(const key of Object.keys(records))delete records[key];
   Object.assign(records,Object.fromEntries(entries));
   persist();syncResult(id);
   notify('已恢复 '+entry.word.name);
  }
 });
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-volume')||b.hasAttribute('data-study-book')){
  const index=Number(b.dataset.volume??b.dataset.studyBook);
  if(b.hasAttribute('data-volume')&&touchShelf.matches){openBookInfo(index);return}
  if(bookInfo.open)bookInfo.close();
  st.selected=index;persist();render();
  if(st.cursor[index]>=books[index].total)confirmRestart();else start('learn');return
 }
 if(b.hasAttribute('data-undo-fuzzy')){
  if(b.undoUntil!==undefined&&(!b.isConnected||performance.now()>=b.undoUntil))return;
  if(b.fuzzySnapshot&&b.fuzzySnapshot!==st.fuzzy)return;
  const id=b.dataset.undoFuzzy,entry=st.fuzzy[id];
  if(!entry)return;
  if(session){
   const schedule=session.marked.get(id);
   session.marked.delete(id);
   if(schedule&&b.dueSnapshot===st.due&&st.due[schedule.key]===schedule.short){
    st.due[schedule.key]=schedule.normal;
   }
  }
  delete st.fuzzy[id];persist();
  if(session?.entries[session.pos])updateFuzzyButton(session.entries[session.pos]);
  if(session){flash('已撤销');$('#sheet')?.focus()}else{syncResult(id);notify('已撤销')}
  return
 }
 if(b.dataset.mark){
  const key=b.dataset.mark;
  b.disabled=true;
  try{
   if(!key.startsWith('api:')&&!lookupWord(key))await loadBook(Number(key.split('-')[0]));
   const word=lookupWord(key);
   if(word&&b.isConnected)markFuzzy(key,word);
  }catch(error){console.warn('词书加载失败',error);notify('无法加载该词条，请重试')}
  finally{b.disabled=false}
  return;
 }
 if(b.hasAttribute('data-forget')){removeFuzzy(b.dataset.forget);return}
 if(b.dataset.say)return speak(b.dataset.say);
 const a=b.dataset.act;if(!a)return;
 if(a==='settings'){if(menu.open)menu.close();return settings()}
 if(a==='checkUpdate')return localApp?.checkUpdate();
 if(a==='legacySaved')return legacySaved();
 if(a==='migrateSaved')return migrateSaved();
 if(a==='restart')return confirmRestart();
 if(a==='confirmRestart'){st.cursor[st.selected]=0;persist(true);render();return start('learn')}
 if(a==='studySound')return speak(session.entries[session.pos].word.name);
 if(a==='toggleFuzzy')return toggleFuzzy();
 if(a==='translate'){
  const key=b.closest('.result-row')?.dataset.key,word=key&&lookupWord(key);
  if(word)return translateOnline(key,word,b);
 }
 if(['learn','review','fuzzy'].includes(a))return start(a);
 if(a==='backup'){backupUI.menu();return}
 if(backupUI.handle(b,a))return;
 if(a==='continueGroup')return start('learn');
 if(a==='moreFuzzy'){
  const entries=Object.entries(st.fuzzy),batch=entries.slice(fuzzyLimit,fuzzyLimit+20);
  $('#fuzzy-entries').insertAdjacentHTML('beforeend',batch.map(fuzzyRow).join(''));
  fuzzyLimit+=20;if(fuzzyLimit>=entries.length)b.remove();
  hydrateFuzzyGlosses(batch);return;
 }
 if(a==='moreReview')return appendReview(b.closest('.review-group'));
 if(a==='moreWords'){
  const list=$('#local-matches'),previous=list.childElementCount;
  appendMatches(list);
  list.children[previous]?.querySelector('summary')?.focus({preventScroll:true});
  if(shownMatches>=searchMatches.length)b.remove();return
 }
 if(a==='retryOnline'){const slot=b.closest('.online-match');return lookupOnline(slot?.dataset.query,slot)}
 if(a==='retrySearch'){searchIndexes=null;return searchWords()}
 if(a==='dailySound')return speak(pick()[0]);
 if(a==='goal'){show('<h2>每日新词目标</h2><form id="goal"><label>每天学习 <input type="number" min="1" max="200" required value="'+st.goal+'"> 个新词</label><div class="actions"><button class="primary">保存目标</button></div></form>');$('#goal').onsubmit=e=>{e.preventDefault();st.goal=Number($('#goal input').value);persist();dialog.close();render()};return}
});
window.addEventListener('hashchange',()=>{
 if(location.hash==='#study'){if(!session)location.replace('#home');return}
 pendingLookup?.abort();pendingTranslation?.abort();clearTimeout(searchTimer);
 if(dialog.open){dialog.close();loadId++;session=null;dialog.classList.remove('focus-mode');document.body.classList.remove('studying')}
 if(bookInfo.open)bookInfo.close();
 render();window.scrollTo(0,0);
});

// A short, clipped wash begins at the contact point. The study sheet owns its gestures.
function pressFeedback(event){
 const control=event.target.closest('button:not(#sheet,.volume),nav a,.swap,a.soft,.counts a,.mobile-shortcuts a,.result-row summary');
 if(!control||control.disabled||reducedMotion.matches)return;
 const box=control.getBoundingClientRect();
 const wash=document.createElement('span'),ink=document.createElement('i');
 wash.setAttribute('aria-hidden','true');wash.className='wash';
 ink.style.left=(event.type==='keydown'?box.width/2:event.clientX-box.left)+'px';
 ink.style.top=(event.type==='keydown'?box.height/2:event.clientY-box.top)+'px';
 ink.style.setProperty('--diam',2*Math.hypot(box.width,box.height)+'px');
 control.querySelector('.wash')?.remove();wash.append(ink);control.append(wash);
 ink.addEventListener('animationend',()=>wash.remove(),{once:true})
}
document.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)pressFeedback(e)});
document.addEventListener('keydown',e=>{if(!e.repeat&&['Enter',' '].includes(e.key))pressFeedback(e)});

function appendReview(group){
 const index=Number(group.dataset.reviewGroup),list=group.querySelector('ul');
 const entries=reviewGroups[index],shown=list.childElementCount;
 list.insertAdjacentHTML('beforeend',reviewRows(entries.slice(shown,shown+20),index));
 if(list.childElementCount>=entries.length)group.querySelector('button')?.remove();
}
document.addEventListener('toggle',event=>{
 const group=event.target;
 if(group.matches('.review-group[open]')&&!group.querySelector('li'))appendReview(group);
},true);
function confirmRestart(){
 show('<h2>重新学习本词书</h2><p>学习位置会回到第一词，保留每日记录、模糊词和复习计划。</p><div class="actions">'+btn('confirmRestart','从第一词开始')+'</div>');
}
function settings(){
 const version=localApp?.versionName?.();
 show('<h2>数据与设置</h2>'+(version?'<p>Android 版 v'+esc(version)+'</p>':'')+'<p>'+privacy+'</p><div class="actions">'+
  btn('backup','学习记录备份')+(version?btn('checkUpdate','检查更新','outline'):'')+
  (Object.keys(st.saved).length?btn('legacySaved','查看历史收藏','outline'):'')+'</div>');
}
function legacySaved(){
 const entries=Object.entries(st.saved);
 show('<h2>历史收藏</h2><p>共 '+entries.length+' 词。迁移后可在模糊单词中背诵和管理。</p>'+
  '<ul>'+entries.map(([,word])=>'<li lang="en">'+esc(word.name)+'</li>').join('')+'</ul>'+
  '<div class="actions">'+btn('migrateSaved','迁入模糊单词')+'</div>');
}
function migrateSaved(){
 const previousFuzzy={...st.fuzzy},saved=st.saved;
 for(const [key,word] of Object.entries(saved)){
  const id=wordId(key,word.name);
  st.fuzzy[id]??={key,word};
 }
 st.saved={};
 if(!persist(true)){st.saved=saved;st.fuzzy=previousFuzzy;return}
 render();settings();notify('历史收藏已迁入模糊单词');
}

const backupUI=createBackupUI({
 storage,localApp,dialog,show,notify,clearToast:()=>clearFeedback($('#toast')),loadBook,lookupWord,render,
 getProgress:()=>st,
 replaceProgress(progress){
  const previous=st,hadPendingSave=!!saveTimer;
  st={...progress,revision:previous.revision||0};
  if(persist(true))return true;
  st=previous;
  if(hadPendingSave)saveTimer=setTimeout(flushProgress,1200);
  return false;
 }
});

function wordleafBack(){
 if(menu.open){menu.close();return true}
 if(bookInfo.open){bookInfo.close();return true}
 if(dialog.open){leave();return true}
 if(page!=='home'){navigate('home');return true}
 return false;
}
function navigate(next){
 if(page===next)return;
 pendingLookup?.abort();pendingTranslation?.abort();clearTimeout(searchTimer);
 if(dialog.open)dialog.close();
 history.replaceState(null,'','#'+next);
 render();window.scrollTo(0,0);
}
document.addEventListener('click',event=>{
 const anchor=event.target.closest('a[href^="#"]');
 if(!anchor||event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||session)return;
 const next=anchor.getAttribute('href').slice(1);
 if(!Object.prototype.hasOwnProperty.call(tabs,next))return;
 event.preventDefault();
 navigate(next);
});

if(location.hash==='#study')history.replaceState(null,'','#home');
render();
window.Wordleaf=Object.freeze({back:wordleafBack,flush:flushProgress});
})();
