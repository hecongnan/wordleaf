const StudySchedule = {
 reviewInterval(previous, marked) {
  return marked ? 0 : Math.min(90, Math.max(1, (previous || 0) * 2));
 }
};

StudySchedule.plan=function(due,now=new Date()){
 const tomorrow=new Date(now),afterTomorrow=new Date(now);
 tomorrow.setHours(24,0,0,0);afterTomorrow.setHours(48,0,0,0);
 const groups=[[],[],[],[]];
 const ordered=Object.values(due).sort((a,b)=>a.at-b.at);
 for(const entry of ordered){
  const group=entry.at<=now?0:entry.at<tomorrow?1:entry.at<afterTomorrow?2:3;
  groups[group].push(entry);
 }
 return {groups,tomorrow,afterTomorrow,next:ordered[groups[0].length]};
};

// Session transitions have no DOM or storage dependencies.
// completed is the first position which can still earn progress.
const StudySession=(()=>{
 const {normalize,wordId}=ProgressBackup;
 function create(mode,book,entries,startIndex=0){
  return {mode,book,entries,startIndex,historyCount:0,pos:0,completed:0,reveal:false,marked:new Map()};
 }
 function record(s,st,e,brief,now){
  const current=st.due[e.key];
  const moved=e.originalKey&&e.originalKey!==e.key;
  const original=moved?st.due[e.originalKey]:null;
  const sameWord=record=>record&&normalize(record.word.name)===normalize(e.word.name);
  const previous=sameWord(current)?current:sameWord(original)?original:null;
  // During catalog migration the destination can still belong to another word.
  const key=moved&&current&&!sameWord(current)?e.originalKey:e.key;
  if(!moved||!st.due[key]||sameWord(st.due[key])){
   if(key!==e.originalKey&&sameWord(original))delete st.due[e.originalKey];
   const interval=StudySchedule.reviewInterval(previous?.interval,false);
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
   const today=ProgressState.dateKey(new Date(now));
   st.days[today]=Math.min(Number.MAX_SAFE_INTEGER,(st.days[today]||0)+1);
  }
 }
 function advance(s,st,brief,now=Date.now()){
  const entry=s.entries[s.pos];
  if(!entry)return 'end';
  if(!s.reveal){s.reveal=true;return 'revealed'}
  const fresh=s.pos===s.completed;
  if(fresh)record(s,st,entry,brief,now);
  s.pos++;
  s.completed=Math.max(s.completed,s.pos);
  s.reveal=false;
  return fresh?'completed':'revisited';
 }
 function previous(s,words){
  if(s.pos===0){
   if(!s.startIndex)return false;
   const index=--s.startIndex;
   s.entries.unshift({key:s.book+'-'+index,word:words[index]});
   s.historyCount++;
   s.completed++;
  }else{s.pos--}
  s.reveal=true;
  return true;
 }
 return {create,advance,previous};
})();
