function createLibrary(){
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
return {cache,readBook,loadBook};
}
function createSpeaker(localApp,notify){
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
return speak;
}
