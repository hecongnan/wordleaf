const books=[
 ['英语四级词汇','CET-4','CET4_T',2607,'#416f59'],['英语六级词汇','CET-6','CET6_T',2345,'#405c7c'],['考研英语词汇','考研','KaoYan_3_T',3728,'#ac6848'],['英语专四词汇','TEM-4','Level4luan_2_T',4025,'#766489'],['英语专八词汇','TEM-8','Level8luan_2_T',12197,'#394b56'],
 ['新东方六级词汇（乱序版）','CET-6','XDF_CET6_Luan',2426,'#42724a'],['考研英语红宝书','考研','HongBao_2026',4858,'#98483d']
];
const lines={menu:'M4 6h16M4 12h16M4 18h16',fuzzy:'M3 6q4-5 9 0t9 0 M3 12q4-5 9 0t9 0 M3 18q4-5 9 0t9 0',home:'M3 10l9-7 9 7v10h-6v-7H9v7H3z',books:'M3 4h4v16H3z M10 4h4v16h-4z M16 5l3-1 3 15-3 1z',review:'M4 9a8 8 0 1 1 0 7 M4 3v6h6 M12 7v5l3 2',search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',date:'M4 5h16v16H4z M8 3v5m8-5v5M4 10h16',sound:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8m3-11q7 7 0 14',book:'M2 5q6-2 10 2q4-4 10-2v14q-6-2-10 1q-5-3-10-1z M12 7v13',target:'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l8-8',check:'M4 12l5 5L20 6',play:'M7 4l13 8-13 8z',settings:'M3 7h9m4 0h5M3 17h3m4 0h11 M12 4v6M7 14v6',sun:'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2'};
const icon=k=>'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="'+lines[k]+'"/></svg>';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateKey=()=>new Date().toLocaleDateString('sv-SE');
let st={selected:0,cursor:{},days:{},due:{},saved:{},fuzzy:{},goal:20};
const localApp=window.WordleafLocal;
function readProgress(raw){
 try{const value=JSON.parse(raw);return value && typeof value.cursor==='object' && typeof value.days==='object'?value:null}catch{return null}
}
let stored;
try{stored=readProgress(localStorage.getItem('wordleaf1'))}catch{}
if(localApp){
 const backup=readProgress(localApp.readProgress());
 if(backup && (!stored || (backup.revision||0)>(stored.revision||0))){
  stored=backup;try{localStorage.setItem('wordleaf1',JSON.stringify(stored))}catch{}
 }else if(stored && (!backup || stored.revision!==backup.revision)){
  localApp.saveProgress(JSON.stringify(stored))
 }
}
if(stored)Object.assign(st,stored);
function feedback(node,text,undoId,onUndo){
 node.textContent=text;
 if(undoId||onUndo){
  const mark=document.createElement('span');
  mark.className='mark-burst';mark.setAttribute('aria-hidden','true');mark.textContent='✓';
  node.prepend(mark);
  const undo=document.createElement('button');
  undo.type='button';undo.textContent='撤销';
  if(onUndo)undo.onclick=onUndo;else undo.dataset.undoFuzzy=undoId;
  node.append(' ',undo);
 }
 clearTimeout(node.feedbackTimer);
 node.feedbackTimer=setTimeout(()=>node.replaceChildren(),(undoId||onUndo)?8000:2600);
}
const notify=(text,id)=>feedback($('#toast'),text,id);
function persist(){
 if(localApp)st.revision=(st.revision||0)+1;
 const snapshot=JSON.stringify(st);let saved=false;
 try{localStorage.setItem('wordleaf1',snapshot);saved=true}catch{}
 if(localApp){try{saved=localApp.saveProgress(snapshot)||saved}catch{}}
 if(!saved)notify('未能保存本次学习记录');return saved
}
const tabs={home:'学习总览',books:'单词书架',review:'复习计划',fuzzy:'模糊单词',search:'搜索单词'};
const daily=[
 ['embrace','ɪmˈbreɪs','v. 拥抱；欣然接受','Embrace the chance to learn something new.'],
 ['cultivate','ˈkʌltɪveɪt','v. 培养；耕作','Reading helps cultivate curiosity.'],
 ['explore','ɪkˈsplɔːr','v. 探索；探究','Explore one new idea each day.'],
 ['persist','pərˈsɪst','v. 坚持；持续','Small habits persist with practice.']
];
const pick=()=>daily[Math.floor(Date.parse(dateKey())/86400000)%daily.length];
let page,session,loadId=0;
const shelves=[
 ['大学英语','四级与六级考试词汇。',[0,1],'#548267'],
 ['英语专业','专业四级与专业八级考试词汇。',[3,4],'#83749a'],
 ['考研英语','按备考计划积累考研英语词汇。',[2],'#a67549'],
 ['专项词书','按所选版本的词表顺序背诵。',[5,6],'#9a6358']
];
const editions=[
 ['四级词汇','CET 4','从四级词表开始，逐词回忆中文释义。','#c4e2cd','#224e3c'],
 ['六级词汇','CET 6','学习六级考试词汇，遇到不熟悉的词可加入模糊单词。','#c4d9eb','#2d526e'],
 ['考研词汇','考研','通过词卡学习考研词汇，按每日目标安排进度。','#edd3ab','#694628'],
 ['专四词汇','TEM 4','面向英语专业四级备考，逐步积累专业英语词汇。','#e1d0e8','#594064'],
 ['专八词汇','TEM 8','面向英语专业八级备考，分组学习并复习到期词条。','#cadcda','#325650'],
 ['新东方六级词汇','乱序版','按 30 个课时的乱序词表学习，收录单词与词组。','#d7e3b4','#475d34'],
 ['考研英语红宝书','2026','采用 2026 版红宝书词表，按原词序积累考研词汇。','#f2ccbb','#783e33']
];
const coverDrawings=[
 '<path d="M22 56q19-11 39 2q20-13 39-2v31q-22-9-39 2q-19-11-39-2z" fill="currentColor" opacity=".18"/><path d="M18 48q21-8 43 5q18-14 43-12v35q-22 0-43 13q-18-12-43-11zM61 53v34M26 56q12-3 25 3M70 56q12-7 23-7"/><circle cx="77" cy="25" r="11" fill="#e2ac65" stroke="none"/>',
 '<circle cx="60" cy="55" r="32"/><ellipse cx="60" cy="55" rx="14" ry="32" transform="rotate(24 60 55)"/><path d="M30 43q27 19 59 23M34 74q18-3 35 9M58 89l-3 9m-15 2h34"/><circle cx="84" cy="34" r="6" fill="#e9a65c" stroke="none"/>',
 '<path d="M14 84l32-45 15 21 16-27 31 51z" fill="currentColor" opacity=".18"/><path d="M13 85l33-46 16 23m-17 23l32-53 32 53zM66 51l10 4 7-8"/><circle cx="34" cy="26" r="10" fill="#d49a54" stroke="none"/>',
 '<path d="M15 79q22-32 44-19t46-26M29 83h66"/><path d="M46 70l8-24 31-30 14 13-32 30z" fill="currentColor" opacity=".2"/><path d="M46 70l8-24 31-30 14 13-32 30zM54 46l13 13M61 49l28-27"/><circle cx="28" cy="62" r="5" fill="#dc995c" stroke="none"/>',
 '<path d="M22 83h78M25 77h71M30 68V46m14 22V46m15 22V46m15 22V46m15 22V46M19 39l41-22 42 22zM24 43h73"/><circle cx="60" cy="31" r="4" fill="#c4944b" stroke="none"/>',
 '<path d="M22 79q27 10 37-18t36-31" stroke-dasharray="3 5"/><path d="M28 57q-9-26 18-27q1 21-18 27zm35 2q6-23 28-15q-8 21-28 15z" fill="currentColor" opacity=".45"/><circle cx="96" cy="28" r="7" fill="#c89750" stroke="none"/>',
 '<path d="M17 74l68-17 18 8-67 18zM17 74v7l19 9 67-18v-7M20 60l67-17 17 9-68 17zM20 60v7l16 9 68-17v-7M19 46l67-17 17 8-68 17zM19 46v7l16 9 68-17v-8"/><path d="M49 47l9-2v13l-5-2-4 4z" fill="#ca8647" stroke="none"/>'
];
function volume(i){
 const [name,,,total]=books[i], [title,edition,description,paper,ink]=editions[i];
 const learned=st.cursor[i]||0,cta=learned?'继续背诵':'开始背诵';
 return `<button class="volume" data-volume="${i}" style="--paper-color:${paper};--cover-ink:${ink}" aria-label="${esc(name)}，${cta}" aria-describedby="details-${i}">
 <span class="ribbon" aria-hidden="true"></span>
 <span class="leaf"><b>${title}</b><span class="blurb" id="details-${i}">${description}</span><span class="volume-progress">已学 ${learned.toLocaleString()} / ${total.toLocaleString()}</span><span class="volume-cta">${cta}</span></span>
 <span class="hinge" aria-hidden="true"><span class="coverface"><strong>${title}</strong><span class="edition">${edition}</span>
 <svg class="bookdrawing" viewBox="0 0 120 110" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${coverDrawings[i]}</svg>
 <span class="coverfoot"><i>Wordleaf</i><span>${total.toLocaleString()} 词条</span></span></span><span class="endpaper"></span></span></button>`
}
function bookGrid(){
 return '<div class="shelf-grid">'+shelves.map(([title,description,ids,color])=>`<section class="shelf-group" style="--shelf-accent:${color}"><h3>${title}</h3><p>${description}</p><div class="plank">${ids.map(volume).join('')}</div></section>`).join('')+'</div>'
}
const btn=(action,label,cl='primary')=>'<button class="'+cl+'" data-act="'+action+'">'+label+'</button>';
function definitionRows(word){
 const senses=[], related=[];
 // Older backups can have several related entries glued to a single sense.
 const inlineTerm=/(?<=[\u3400-\u9fff；;）)])\s*(?=[A-Za-z][A-Za-z '’-]*[：:])/g;
 for(const raw of word.trans){
  const separatePos=raw.replace(/([\u3400-\u9fff）)\]】>；;。，])\s*(?=(?:abbr|adj|adv|vt|vi|v|n|prep|conj|pron|interj|int|aux|num)\.)/g,'$1\n');
  const lines=separatePos.replace(inlineTerm,'\n').split('\n');
  for(const line of lines){
   const text=line.trim().replace(/[；;]$/,'');
   if(!text)continue;
   const match=text.match(/^([A-Za-z][^：:]*?)[：:]\s*(.+)$/);
   if(match && !/[\u3400-\u9fff]/.test(match[1])){
    related.push('<span class="gloss-row"><strong lang="en">'+esc(match[1])+'</strong>　'+esc(match[2].replace(/\|/g,'、'))+'</span>');
   }else{
    const notes=[];
    const meaning=text.replace(/[（(\[]([^()（）\[\]]+)[）)\]]/g,(whole,inner)=>{
     const note=inner.trim();
     const form=/^(?:亦?作|也作|等于|亦称作|全称|简写为?|过去式|过去分词|现在分词|复数|名词|形容词|副词|动词|异体字)\s*[A-Za-z]/;
     const origin=/[A-Za-z]\s*的?(?:ing形式|过去|现在分词|三单|第三人称|第二人称|复数|比较级|最高级|缩写|变形|变体|所有格|宾格|反身代词)/;
     if(!form.test(note)&&!origin.test(note))return whole;
     notes.push(...note.split(/[，,、]\s*|\s+(?=过去分词|现在分词|第三人称单数)/).filter(Boolean));
     return '';
    }).replace(/[；;]\s*常作\s+([A-Za-z]+\s+[^；;]+)/g,(_,form)=>{notes.push('常作 '+form);return ''}).trim();
    if(/^也作\s+[a-z]/i.test(meaning))notes.push(meaning);
    else if(meaning)senses.push('<span class="gloss-row">'+esc(meaning.replace(/^([a-z]+\.)(?=[\u3400-\u9fff（【\[])/,'$1 '))+'</span>');
    for(const note of notes)related.push('<span class="gloss-row">'+esc(note)+'</span>');
   }
  }
 }
 return senses.join('')+(related.length?'<span class="related-words"><span class="related-title">相关词与词组</span>'+related.join('')+'</span>':'');
}
let searchText='',fuzzyLimit=20,searchTimer;
const onlineWords=new Map();
let pendingLookup;
function lookupWord(key){
 if(key.startsWith('api:'))return onlineWords.get(key)||st.fuzzy['w:'+key.slice(4)]?.word;
 const [book,index]=key.split('-').map(Number);
 return cache[book]?.[index];
}
function dictionaryCredit(word){
 return '<small class="dict-credit">在线词典 · <a href="https://freedictionaryapi.com/" target="_blank" rel="noreferrer">FreeDictionaryAPI.com</a> · <a href="https://en.wiktionary.org/wiki/'+encodeURIComponent(word.name)+'" target="_blank" rel="noreferrer">Wiktionary</a> · CC BY-SA 4.0</small>';
}
const hasChinese=text=>/[\u3400-\u9fff]/.test(text);
const translating=new WeakMap();
async function ensureChinese(key,word){
 if(hasChinese(word.trans[0]))return true;
 if(translating.has(word))return translating.get(word);
 const task=(async()=>{
  const existing=word.trans.findIndex(hasChinese);
  if(existing>=0){
   word.trans.unshift(...word.trans.splice(existing,1));
  }else{
   const original=word.trans[0];
   const prefix=original.match(/^[a-z]+\.\s*/)?.[0]||'';
   const definition=original.slice(prefix.length);
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
   try{
    // Translate the definition, so different senses of a headword stay distinct.
    const pieces=definition.match(/[\s\S]{1,110}(?:\s+|$)|[\s\S]{1,110}/gu)||[];
    const translated=[];
    for(const piece of pieces){
     const params=new URLSearchParams({q:piece.trim(),langpair:'en|zh-CN'});
     const response=await fetch('https://api.mymemory.translated.net/get?'+params,{signal:controller.signal,credentials:'omit'});
     if(!response.ok)return false;
     const data=await response.json(),text=data.responseData?.translatedText;
     if(Number(data.responseStatus)!==200||data.quotaFinished||typeof text!=='string')return false;
     translated.push(text.trim());
    }
    const gloss=translated.join('');
    if(!hasChinese(gloss))return false;
    word.trans[0]=prefix+gloss+'（机译） · '+definition;
   }catch{return false}finally{clearTimeout(timer)}
  }
  const saved=st.fuzzy[wordId(word)];
  if(saved?.key===key){saved.word=word;persist()}
  return true;
 })();
 translating.set(word,task);
 try{return await task}finally{translating.delete(word)}
}
async function lookupOnline(query,slot){
 const key='api:'+query;
 slot.dataset.query=query;slot.textContent='正在查询在线词典…';
 const controller=new AbortController();
 pendingLookup?.abort();pendingLookup=controller;
 const timeout=setTimeout(()=>controller.abort(),8000);
 try{
  let word=lookupWord(key);
  if(!word){
   const response=await fetch('https://freedictionaryapi.com/api/v1/entries/en/'+encodeURIComponent(query)+'?translations=true',{signal:controller.signal,credentials:'omit'});
   if(response.status===404){slot.textContent='在线词典未收录这个词。';return}
   if(!response.ok)throw Error();
   const data=await response.json(),trans=new Set();
   let phonetic='',example='';
   const labels={noun:'n.',verb:'v.',adjective:'adj.',adverb:'adv.',preposition:'prep.',pronoun:'pron.',conjunction:'conj.',interjection:'interj.'};
   for(const entry of data.entries||[]){
    phonetic||=entry.pronunciations?.find(p=>p.type==='ipa')?.text||'';
    for(const sense of entry.senses||[]){
     if(!sense.definition)continue;
     const chinese=(sense.translations||[]).filter(t=>['zh','cmn','yue'].includes(t.language?.code)).map(t=>t.word);
     const gloss=[...new Set(chinese)].slice(0,4).join('、');
     trans.add((labels[entry.partOfSpeech]||entry.partOfSpeech||'')+' '+(gloss?gloss+' · ':'')+sense.definition);
     example||=sense.examples?.find(e=>typeof e==='string')||'';
    }
   }
   if(!trans.size){slot.textContent='在线词典未收录这个词。';return}
   word={name:query,trans:[...trans],ukphone:phonetic.replace(/^\/|\/$/g,'')};
   if(example)word.example=[example,''];
   onlineWords.set(key,word);
  }
  if(!slot.isConnected||controller.signal.aborted)return;
  slot.textContent='正在准备中文释义…';
  const ready=await ensureChinese(key,word);
  if(slot.isConnected)slot.innerHTML=resultRow(key,word,resultAction(key,word))+(ready?'':'<p>中文释义暂时不可用，已显示英文原释义。 '+btn('retryOnline','重试在线查询','outline')+'</p>');
 }catch{if(slot.isConnected)slot.innerHTML='暂时无法连接在线词典。 '+btn('retryOnline','重试在线查询','outline')}
 finally{clearTimeout(timeout);if(pendingLookup===controller)pendingLookup=null}
}
function resultAction(key,word){
 const id=wordId(word);
 return st.fuzzy[id]?'<button disabled class="outline marked">✓ 已加入</button>':
  '<button class="outline" data-mark="'+esc(key)+'" aria-label="加入模糊词 '+esc(word.name)+'">＋ 模糊词</button>';
}
function resultRow(key,word,action){
 const book=Number(key.split('-')[0]);
 return '<article class="search-hit result-row" data-key="'+esc(key)+'"><details><summary><b lang="en">'+esc(word.name)+'</b><small>'+esc(key.startsWith('api:')?'在线词典':books[book][1])+'</small><span class="short-gloss">'+esc(word.trans[0])+'</span></summary><div class="full-gloss"></div></details>'+action+'</article>';
}
document.addEventListener('toggle',async event=>{
 const details=event.target;
 if(!details.open||!details.matches('.result-row details'))return;
 const key=details.parentElement.dataset.key;
 let word=lookupWord(key);
 if(!word&&!key.startsWith('api:')){
  const [book,index]=key.split('-').map(Number);
  try{word=(await loadBook(book))[index]}catch{}
 }
 if(!word)word=Object.values(st.fuzzy).find(e=>e.key===details.parentElement.dataset.key)?.word;
 if(!word||!details.isConnected)return;
 if(key.startsWith('api:')&&!hasChinese(word.trans[0])){
  const target=details.querySelector('.full-gloss');
  target.textContent='正在准备中文释义…';
  await ensureChinese(key,word);
  if(!details.isConnected)return;
  details.querySelector('.short-gloss').textContent=word.trans[0];
 }
 details.querySelector('.full-gloss').innerHTML=definitionRows(word)+(word.example?'<div class="result-example"><i lang="en">'+esc(word.example[0])+'</i><span>'+esc(word.example[1])+'</span></div>':'')+(key.startsWith('api:')?dictionaryCredit(word):'');
},true);
function syncResult(id){
 if(page!=='fuzzy'&&page!=='search'){render();return}
 if(page==='fuzzy'){render();return}
 for(const row of document.querySelectorAll('.result-row')){
  const key=row.dataset.key,word=lookupWord(key);
  if(wordId(word)!==id)continue;
  const button=row.querySelector('button'),focused=document.activeElement===button;
  button.outerHTML=resultAction(key,word);
  if(focused)row.querySelector('button').focus({preventScroll:true});
 }
}
let searchMatches=[],shownMatches=0;
function appendMatches(list){
 const batch=searchMatches.slice(shownMatches,shownMatches+20);
 list.insertAdjacentHTML('beforeend',batch.map(({word,book,index})=>resultRow(book+'-'+index,word,resultAction(book+'-'+index,word))).join(''));
 shownMatches+=batch.length;
}
async function searchWords(){
 const input=$('#word-query'),results=$('#search-results');
 if(!input||!results)return;
 pendingLookup?.abort();
 const query=input.value.trim().toLowerCase();
 const english=/^[a-z][a-z '’-]{0,79}$/.test(query);
 if(!query){results.textContent='输入英文可查本地和在线词典，输入中文可搜本地释义。';return}
 results.textContent='正在查词…';
 try{
  const dictionaries=await Promise.all(books.map((_,i)=>loadBook(i).catch(()=>null)));
  if(!results.isConnected||location.hash!=='#search'||input.value.trim().toLowerCase()!==query)return;
  const hits=new Map();
  for(const [book,words] of dictionaries.entries()){
   if(!words)continue;
   for(const [index,word] of words.entries()){
    const name=word.name.toLowerCase().trim();
    const rank=name===query?0:name.startsWith(query)?1:name.includes(query)?2:word.trans.some(t=>t.includes(query))?3:4;
    if(rank===4||hits.has(name)&&hits.get(name).rank<=rank)continue;
    hits.set(name,{word,book,index,rank});
   }
  }
  searchMatches=[...hits.values()].sort((a,b)=>a.rank-b.rank);shownMatches=0;
  results.innerHTML='<div id="local-matches"></div>';
  appendMatches($('#local-matches'));
  if(shownMatches<searchMatches.length)results.insertAdjacentHTML('beforeend',btn('moreWords','显示更多','soft'));
  if(english&&!hits.has(query)){
   const slot=document.createElement('div');slot.className='online-match';results.prepend(slot);
   lookupOnline(query,slot);
  }else if(!searchMatches.length){$('#local-matches').textContent='没有找到匹配的单词。'}
  if(dictionaries.includes(null)){
   results.insertAdjacentHTML('beforeend','<p>部分本地词书加载失败。 '+btn('retrySearch','重试','outline')+'</p>');
  }
 }catch{if(results.isConnected && location.hash==='#search' && input.value.trim().toLowerCase()===query)results.innerHTML='词书加载失败。 '+btn('retrySearch','重试','outline')}
}
document.addEventListener('input',event=>{
 if(event.target.id!=='word-query')return;
 searchText=event.target.value;pendingLookup?.abort();$('#search-results').replaceChildren();clearTimeout(searchTimer);
 searchTimer=setTimeout(searchWords,350);
});
const menu=$('#mobile-menu'),menuButton=$('#open-menu'),mainNav=$('nav');
const compactMenu=matchMedia('(max-width:690px), (pointer:coarse) and (max-width:960px)');
menuButton.innerHTML=icon('menu')+' 菜单';
function placeNavigation(){
 if(compactMenu.matches){menu.append(mainNav)}
 else{
  if(menu.open)menu.close();
  menuButton.after(mainNav);
 }
}
placeNavigation();compactMenu.addEventListener('change',placeNavigation);
menuButton.onclick=()=>{
 menu.showModal();menuButton.setAttribute('aria-expanded','true');
 document.body.classList.add('menu-open');
 (mainNav.querySelector('[aria-current="page"]')||$('#close-menu')).focus();
};
$('#close-menu').onclick=()=>menu.close();
menu.addEventListener('click',event=>{
 if(event.target.closest('nav a')){menu.close();return}
 if(event.target!==menu)return;
 const bounds=menu.getBoundingClientRect();
 if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)menu.close();
});
menu.addEventListener('close',()=>{
 menuButton.setAttribute('aria-expanded','false');document.body.classList.remove('menu-open');
});
function renderNavigation(){
 $('nav').innerHTML=Object.entries(tabs).map(([k,v])=>'<a href="#'+k+'" '+(page===k?'class="active" aria-current="page"':'')+'>'+icon(k)+v+'</a>').join('');
 $('#crumb').innerHTML=icon('book')+' 学习空间 <span aria-hidden="true">/</span> '+tabs[page];
}
let reviewTimer;
function reviewPlan(){
 const now=new Date(),tomorrow=new Date(now),afterTomorrow=new Date(now);
 tomorrow.setHours(24,0,0,0);afterTomorrow.setHours(48,0,0,0);
 const groups=[[],[],[],[]],labels=['现在可复习','今天稍后','明天','更晚'];
 const ordered=Object.values(st.due).sort((a,b)=>a.at-b.at);
 for(const entry of ordered){
  const group=entry.at<=now?0:entry.at<tomorrow?1:entry.at<afterTomorrow?2:3;
  groups[group].push(entry);
 }
 const time=at=>new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
 const date=at=>new Date(at).toLocaleDateString('zh-CN',{month:'short',day:'numeric'});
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
  html+='<details class="item review-group"'+(i===0?' open':'')+'><summary>'+labels[i]+' · '+entries.length+' 词</summary><ul>'+
   entries.map(e=>'<li><b lang="en">'+esc(e.word.name)+'</b><small>'+(i===3?date(e.at)+' ':'')+(i===0?'待复习':time(e.at))+'</small></li>').join('')+'</ul></details>';
 });
 if(next)reviewTimer=setTimeout(()=>{if(location.hash==='#review'&&!session)render()},Math.max(100,Math.min(next.at,tomorrow.getTime())-Date.now()+50));
 return html;
}
function render(){
 clearTimeout(reviewTimer);
 if(location.hash==='#study')return;
 if(location.hash==='#saved')history.replaceState(null,'','#search');
 page=location.hash.slice(1);if(!tabs[page])page='home';
 renderNavigation();$('#date').innerHTML=icon('date')+new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'});
 const b=books[st.selected],w=pick(),done=st.days[dateKey()]||0,due=Object.entries(st.due).filter(([,v])=>v.at<=Date.now());
 let html='<h1>'+tabs[page]+'</h1>';
 if(page==='home'){
 const completed=st.cursor[st.selected]||0, percent=Math.min(100,Math.round(done/st.goal*100));
 const covers=['College English','College English','Graduate English','English Major','English Major','New Oriental','2026 Edition'];
 html=`<div class="mast"><h1>学习空间</h1>${'<a class="soft" href="#search">搜索单词</a>'}</div>
 <div class="mobile-goal"><div><span>今日新学 <strong>${done} / ${st.goal}</strong></span>${btn('goal','调整目标','soft')}</div><progress aria-label="每日目标完成进度" max="${st.goal}" value="${Math.min(done,st.goal)}"></progress></div>
 <article class="feature" style="--binding:${b[4]}">
  <div class="featurecopy"><span class="featurelabel">${icon('book')} 当前词书</span><h2>${b[0]}</h2>
  <p>已学 ${completed.toLocaleString()} / ${b[3].toLocaleString()} 词</p>
  <div class="featureactions">${btn('learn',icon('play')+(completed?'继续学习':'开始学习'))}<a class="swap" href="#books">切换词书</a></div></div>
  <div class="bookstage" aria-hidden="true"><div class="orbit"></div><div class="physicalbook"><div class="jacket"><small>Wordleaf</small><strong>${b[1]}</strong><em>${covers[st.selected]}</em><i class="jacketart"></i><span>${b[0]}</span></div></div></div>
 </article>
 <div class="mobile-shortcuts"><a href="#review">待复习 <strong>${due.length} 词 ›</strong></a><a href="#fuzzy">我的模糊词 <strong>${Object.keys(st.fuzzy).length} 词 ›</strong></a></div>
 <section class="spread"><div class="dailyplan"><div class="row"><h2>今日学习</h2>${btn('goal',icon('settings')+' 调整目标','soft')}</div>
 <div class="planbody"><div class="meter" style="--fill:${percent}%"><strong>${percent}<small>%</small></strong></div><div class="counts">
 <div><strong>${done}<small> / ${st.goal}</small></strong><span>今日新学</span></div>
 <a href="#review"><strong>${due.length}</strong><span>待复习</span></a>
 <div><strong>${Object.values(st.cursor).reduce((a,b)=>a+b,0)}</strong><span>累计学习</span></div></div></div></div>
 <article class="dailyquote"><div class="row"><span class="label">${icon('sun')} 每日一词</span>${btn('dailySound',icon('sound'),'iconbtn')}</div>
 <div class="quotehead"><h2 lang="en">${w[0]}</h2><small>/${w[1]}/</small></div><p>${w[2]}</p><footer>${w[3]}</footer></article></section>
 <div class="row sectionhead"><h2>单词书架</h2><a class="soft" href="#books">查看全部</a></div>${bookGrid()}<div class="backup-entry">${btn('backup','学习记录备份','outline')}</div>`;
 }else if(page==='books'){html+='<p class="intro">翻开封面，查看词书介绍与学习进度。</p>'+bookGrid()+'<a class="source" href="https://github.com/RealKai42/qwerty-learner/tree/master/public/dicts" target="_blank" rel="noreferrer">词库来源 · Qwerty Learner</a><a class="source" href="https://github.com/KyleBing/english-vocabulary" target="_blank" rel="noreferrer">双语例句 · English Vocabulary</a><a class="source" href="https://lzctuhao-iqjxs8f9-lzctuhao.4everland.app/2021/0704/folder-ganhuo/xdflevel6/" target="_blank" rel="noreferrer">新东方六级乱序版 · 30 课时词表</a><a class="source" href="https://github.com/RealKai42/qwerty-learner/blob/master/public/dicts/hongbaoshu-2026.json" target="_blank" rel="noreferrer">2026 考研红宝书 · 词表来源</a>'}
 else if(page==='review'){html+=reviewPlan()}
 else if(page==='search'){
  html+='<label class="word-search"><span>英文或中文释义</span><input type="search" id="word-query" value="'+esc(searchText)+'" placeholder="搜索单词或中文释义"></label><div id="search-results" aria-live="polite"></div>';
 }else if(page==='fuzzy'){
  const entries=Object.entries(st.fuzzy);
  html+='<div class="fuzzy-toolbar"><span>共 '+entries.length+' 词</span>'+(entries.length?btn('fuzzy',icon('play')+' 开始背诵'):'')+'</div>';
  html+=entries.slice(0,fuzzyLimit).map(([id,{key,word}])=>resultRow(key,word,'<button class="outline" data-forget="'+esc(id)+'" aria-label="移除 '+esc(word.name)+'">移除</button>')).join('')||'<p class="item empty">这里还没有模糊词。背词时双击词卡即可加入。</p>';
  if(entries.length>fuzzyLimit)html+=btn('moreFuzzy','显示更多','soft');
 }
 document.body.dataset.page=page;$('#view').innerHTML=html;if(page==='search'){searchWords();$('#word-query').focus()}const sp=$('[data-act="dailySound"]');if(sp)sp.setAttribute('aria-label','朗读每日一词');
}
const dialog=$('#dialog');
function show(body){$('#panel').innerHTML=body;if(!dialog.open)dialog.showModal()}
let tapTimer,tapPoint;
const cache={};
async function loadBook(book){
 if(!cache[book]){
  const r=await fetch(books[book][2]+'.json');if(!r.ok)throw Error();cache[book]=await r.json()
 }
 return cache[book]
}
function clearTap(){clearTimeout(tapTimer);tapTimer=0;tapPoint=null}
function leave(){
 if(location.hash==='#study')history.back();
 else dialog.close()
}
$('.close').onclick=leave;
dialog.addEventListener('cancel',e=>{if(session){e.preventDefault();leave()}});
dialog.onclose=()=>{
 clearTap();loadId++;session=null;
 dialog.classList.remove('focus-mode');document.body.classList.remove('studying');render();
};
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
   await Promise.all([...ids].map(loadBook));
   entries=entries.map(e=>({key:e.key,word:lookupWord(e.key)||e.word}))
  }
  if(token!==loadId||!dialog.open)return;
  const startIndex=mode==='learn'?Math.min(st.cursor[book]||0,cache[book].length):0;
  session={mode,book,entries,startIndex,historyCount:0,pos:0,completed:0,reveal:false};
  location.hash='study';card()
 }catch{if(token===loadId)show('<h2>词书加载失败</h2><p>请检查连接后重试。</p><div class="actions">'+btn(mode,'重新加载')+'</div>')}
}
const wordId=w=>'w:'+w.name.trim().toLowerCase();
function brief(w){return {name:w.name,trans:w.trans}}
function card(direction=1){
 clearTap();
 const s=session,entry=s.entries[s.pos];
 dialog.classList.toggle('focus-mode',!!entry);document.body.classList.toggle('studying',!!entry);
 const canGoBack=s.pos>0||s.startIndex>0;
 if(!entry){
  show('<h2>'+(s.entries.length>s.historyCount?'本组背诵完成':'当前没有待背词条')+'</h2><p>共完成 '+(s.pos-s.historyCount)+' 个词条。</p><div class="actions">'+(s.mode==='learn' && st.cursor[s.book]<cache[s.book].length?btn('continueGroup','继续背诵'):'')+(canGoBack?btn('previous','上一个单词','outline'):'')+btn('return','返回'+(s.mode==='fuzzy'?'模糊单词':'学习空间'))+'</div>');return
 }
 const w=entry.word,phonetic=w.usphone||w.ukphone;
 let sheet=$('#sheet');
 if(!sheet){
  show('<button id="sheet"></button><button class="previous-word" data-act="previous" aria-keyshortcuts="ArrowLeft">‹ 上一个单词</button><span id="flash" role="status"></span>');
  sheet=$('#sheet');sheet.focus({preventScroll:true})
 }
 $('.previous-word').disabled=!canGoBack;

 const moving=!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof sheet.animate==='function';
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
 const oldTop=title.getBoundingClientRect().top;
 const details=reading.querySelector('.word-details');
 if(s.reveal && !details){
  const content=document.createElement('span');content.className='word-details';
  content.innerHTML=(phonetic?'<span class="phonetic">/'+esc(phonetic)+'/</span>':'')+
   '<span class="definition">'+definitionRows(w)+'</span>'+
   (w.example?'<span class="example"><span lang="en">'+esc(w.example[0])+'</span><span>'+esc(w.example[1])+'</span></span>':'');
  reading.append(content);
  if(entry.key.startsWith('api:')&&!hasChinese(w.trans[0])){
   ensureChinese(entry.key,w).then(ready=>{
    if(!content.isConnected)return;
    content.querySelector('.definition').innerHTML=definitionRows(w)+(ready?'':'<small>中文释义暂时不可用</small>');
    sheet.setAttribute('aria-label',[w.name,...w.trans,'下一个单词'].join('。'));
   });
  }
  if(moving)content.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:190,easing:'ease-out'})
 }else if(!s.reveal && details){details.remove()}
 if(moving && sameWord){
  title.getAnimations().forEach(animation=>animation.cancel());
  const offset=oldTop-title.getBoundingClientRect().top;
  if(offset)title.animate([{transform:'translateY('+offset+'px)'},{transform:'none'}],
   {duration:205,easing:'cubic-bezier(.2,.75,.3,1)'})
 }
 sheet.setAttribute('aria-label',[w.name,s.reveal?w.trans.join('；'):'',s.reveal?w.example?.join(' '):'',s.reveal?'下一个单词':'查看释义'].filter(Boolean).join('。'));
}
function flash(text,id){const n=$('#flash');if(n)feedback(n,text,id)}
function markFuzzy(key,word){
 const id=wordId(word),tell=session?flash:notify;
 if(st.fuzzy[id]){tell('已在模糊单词中');return}
 st.fuzzy[id]={key,word:key.startsWith('api:')?word:brief(word)};persist();
 if(!session)syncResult(id);
 tell('已加入模糊单词 · '+word.name,id);
}
function addFuzzy(){
 const entry=session?.entries[session.pos];
 if(entry && session.mode!=='fuzzy')markFuzzy(entry.key,entry.word);
}
function step(){
 const s=session,e=s?.entries[s.pos];if(!e)return;
 if(!s.reveal){s.reveal=true;card();return}
 if(s.pos===s.completed && s.mode!=='fuzzy'){
  const interval=st.fuzzy[wordId(e.word)]?0:Math.min(90,Math.max(1,(st.due[e.key]?.interval||0)*2));
  st.due[e.key]={word:brief(e.word),interval,at:Date.now()+(interval?interval*86400000:60000)};
  if(s.mode==='learn'){st.cursor[s.book]=(st.cursor[s.book]||0)+1;st.days[dateKey()]=(st.days[dateKey()]||0)+1}
  persist()
 }
 s.pos++;s.completed=Math.max(s.completed,s.pos);s.reveal=false;card()
}
function previousWord(){
 clearTap();
 if(!session)return;
 const s=session;
 if(s.pos===0){
  if(!s.startIndex)return;
  const index=--s.startIndex;
  s.entries.unshift({key:s.book+'-'+index,word:cache[s.book][index]});
  s.historyCount++;
  s.completed++;
 }else{s.pos--}
 s.reveal=false;card(-1);$('#sheet').focus({preventScroll:true})
}
dialog.addEventListener('click',event=>{
 if(event.target.closest('[data-act="previous"]')){previousWord();return}
 if(event.target.closest('[data-act="return"]')){leave();return}
 if(!event.target.closest('#sheet')||!session)return;
 if(session.mode==='fuzzy'||event.detail===0){clearTap();step();return}
 if(tapPoint && Math.hypot(event.clientX-tapPoint.x,event.clientY-tapPoint.y)<44){
  clearTap();addFuzzy();return
 }
 clearTap();
 // Wait until the double-tap window closes before changing the card.
 tapPoint={x:event.clientX,y:event.clientY};
 tapTimer=setTimeout(()=>{clearTap();step()},260)
});
dialog.addEventListener('keydown',event=>{
 if(event.key==='ArrowLeft' && session && !event.altKey && !event.ctrlKey && !event.metaKey){event.preventDefault();previousWord();return}
 if(!session?.entries[session.pos]||event.ctrlKey||event.altKey||event.metaKey)return;
 const action=event.key.toLowerCase();
 if(action==='m'&&session.mode!=='fuzzy'){event.preventDefault();clearTap();addFuzzy()}
});
function speak(t){if(!window.speechSynthesis){notify('此浏览器未提供语音朗读');return}const u=new SpeechSynthesisUtterance(t);u.lang='en-US';u.onerror=e=>{if(e.error!=='interrupted'&&e.error!=='canceled')notify('当前设备无法播放英语语音')};speechSynthesis.cancel();speechSynthesis.speak(u)}
const bookInfo=$('#book-info');
function openBookInfo(index){
 const [name,,,total]=books[index],learned=st.cursor[index]||0;
 $('#book-info-title').textContent=name;
 $('#book-info-description').textContent=editions[index][2];
 $('#book-info-progress').textContent='已学 '+learned.toLocaleString()+' / '+total.toLocaleString()+' 词';
 const launch=$('#book-info-start');
 launch.dataset.studyBook=index;launch.textContent=learned?'继续背诵':'开始背诵';
 bookInfo.showModal();
}
$('#book-info-close').onclick=()=>bookInfo.close();
bookInfo.addEventListener('click',event=>{
 if(event.target!==bookInfo)return;
 const r=bookInfo.getBoundingClientRect();
 if(event.clientY<r.top||event.clientX<r.left||event.clientX>r.right)bookInfo.close();
});
function removeFuzzy(id){
 const entry=st.fuzzy[id];if(!entry)return;
 const position=Object.keys(st.fuzzy).indexOf(id);
 delete st.fuzzy[id];persist();syncResult(id);
 feedback($('#toast'),'已移除 '+entry.word.name,null,()=>{
  if(!st.fuzzy[id]){
   const entries=Object.entries(st.fuzzy);
   entries.splice(position,0,[id,entry]);st.fuzzy=Object.fromEntries(entries);
   persist();syncResult(id);
  }
  notify('已恢复 '+entry.word.name);
 });
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-volume')||b.hasAttribute('data-study-book')){
  const index=Number(b.dataset.volume??b.dataset.studyBook);
  if(b.hasAttribute('data-volume')&&compactMenu.matches){openBookInfo(index);return}
  if(bookInfo.open)bookInfo.close();
  st.selected=index;persist();render();start('learn');return
 }
 if(b.hasAttribute('data-undo-fuzzy')){
  delete st.fuzzy[b.dataset.undoFuzzy];persist();
  if(session){flash('已撤销');$('#sheet')?.focus()}else{syncResult(b.dataset.undoFuzzy);notify('已撤销')}
  return
 }
 if(b.dataset.mark){
  const word=lookupWord(b.dataset.mark);if(word)markFuzzy(b.dataset.mark,word);return
 }
 if(b.hasAttribute('data-forget')){removeFuzzy(b.dataset.forget);return}
 const a=b.dataset.act;if(!a)return;
 if(['learn','review','fuzzy'].includes(a))return start(a);
 if(a==='backup'){backupMenu();return}
 if(a==='continueGroup')return start('learn');
 if(a==='moreFuzzy'){fuzzyLimit+=20;render();return}
 if(a==='moreWords'){
  const list=$('#local-matches'),previous=list.childElementCount;
  appendMatches(list);
  list.children[previous]?.querySelector('summary')?.focus({preventScroll:true});
  if(shownMatches>=searchMatches.length)b.remove();return
 }
 if(a==='retryOnline'){const slot=b.closest('.online-match');return lookupOnline(slot.dataset.query,slot)}
 if(a==='retrySearch')return searchWords();
 if(a==='close')return dialog.close();if(a==='dailySound')return speak(pick()[0]);
 if(a==='goal'){show('<h2>每日新词目标</h2><form id="goal"><label>每天学习 <input type="number" min="1" max="200" required value="'+st.goal+'"> 个新词</label><div class="actions"><button class="primary">保存目标</button></div></form>');$('#goal').onsubmit=e=>{e.preventDefault();st.goal=Number($('#goal input').value);persist();dialog.close()};return}
});
window.addEventListener('hashchange',()=>{
 if(location.hash==='#study'){if(!session)location.replace('#home');return}
 if(dialog.open)dialog.close();
 if(bookInfo.open)bookInfo.close();
 render()
});
if(location.hash==='#study')history.replaceState(null,'','#home');
render();

// A short, clipped wash begins at the contact point. The study sheet owns its gestures.
function pressFeedback(event){
 const control=event.target.closest('button:not(#sheet),nav a,.swap,a.soft,.counts a,.mobile-shortcuts a,.result-row summary');
 if(!control||control.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const box=control.getBoundingClientRect();
 const wash=document.createElement('span'),ink=document.createElement('i');
 wash.setAttribute('aria-hidden','true');wash.className='wash';
 ink.style.left=(event.type==='keydown'?box.width/2:event.clientX-box.left)+'px';
 ink.style.top=(event.type==='keydown'?box.height/2:event.clientY-box.top)+'px';
 ink.style.setProperty('--diam',2*Math.hypot(box.width,box.height)+'px');
 control.querySelector('.wash')?.remove();wash.append(ink);control.append(wash);
 setTimeout(()=>wash.remove(),550)
}
document.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)pressFeedback(e)});
document.addEventListener('keydown',e=>{if(!e.repeat&&['Enter',' '].includes(e.key))pressFeedback(e)});

const undoKey='wordleaf-before-import';
let importPreview;
function backupMenu(message=''){
 importPreview=null;
 let undo=false;try{undo=!!localStorage.getItem(undoKey)}catch{}
 show('<h2>学习记录备份</h2><p>导出到文件，可在换机或重新安装后恢复进度。</p><div class="actions">'+
  btn('exportProgress','导出备份')+btn('importProgress','选择备份文件','outline')+
  (undo?btn('undoProgress','恢复到上次导入前','soft'):'')+'</div><input id="backup-file" type="file" accept=".json,application/json" hidden><p role="status" id="backup-status"></p>');
 $('#backup-status').textContent=message;
 $('#backup-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
   if(file.size>ProgressBackup.limit)throw Error('文件超过 32 MB。');
   previewBackup(await file.text());
  }catch(error){backupMenu(error.message)}
 };
}
function previewBackup(text,undo=false){
 try{
  const {date,progress}=ProgressBackup.decode(text,books);
  importPreview={progress,undo};
  const counts=Object.entries(progress.cursor).map(([index,n])=>'<li>'+esc(books[index][0])+' · '+n+' / '+books[index][3]+'</li>').join('');
  show('<h2>'+ (undo?'恢复导入前的记录':'导入备份预览')+'</h2><small>'+esc(new Date(date).toLocaleString())+'</small><p>当前词书：'+esc(books[progress.selected][0])+'。每日目标 '+progress.goal+' 词。</p><ul>'+counts+'</ul><p>收藏 '+Object.keys(progress.saved).length+' 词 · 模糊单词 '+Object.keys(progress.fuzzy).length+' 词 · 复习计划 '+Object.keys(progress.due).length+' 词</p><p>确认后将替换本机学习记录。</p><div class="actions">'+btn('applyProgress','确认恢复')+btn('backup','取消','outline')+'</div>');
 }catch(error){backupMenu(error.message)}
}
function applyBackup(){
 if(!importPreview)return;
 const {progress,undo}=importPreview,old=st;
 try{
  if(!undo)localStorage.setItem(undoKey,ProgressBackup.encode(old,books));
  st={...progress,revision:old.revision||0};
  if(!persist()){st=old;throw Error('写入失败，已保留当前进度。')}
  importPreview=null;render();backupMenu('学习记录已恢复。')
 }catch(error){st=old;backupMenu('未完成恢复：'+error.message)}
}
document.addEventListener('click',event=>{
 const action=event.target.closest('button')?.dataset.act;
 try{
  if(action==='exportProgress'){
   const data=ProgressBackup.encode(st,books);
   if(new Blob([data]).size>ProgressBackup.limit)throw Error('备份超过 32 MB。');
   const name='Wordleaf-'+dateKey()+'.json';
   if(localApp?.exportBackup){localApp.exportBackup(data,name);return}
   const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  if(action==='importProgress'){$('#backup-file').click()}
  if(action==='undoProgress')previewBackup(localStorage.getItem(undoKey),true);
  if(action==='applyProgress')applyBackup()
 }catch(error){backupMenu(error.message)}
});
