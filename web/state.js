const ProgressState = (() => {
const dateKey = (date = new Date()) => [
 String(date.getFullYear()).padStart(4,'0'), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')
].join('-');
const progressKey='wordleaf1';
const defaults=()=>({selected:0,cursor:{},days:{},due:{},saved:{},fuzzy:{},goal:20,catalogRevision:1});
function readProgress(raw,books,salvage=false){
 if(!raw)return null;
 try{return ProgressBackup.clean(JSON.parse(raw),books,{compact:true,salvage,clampCursors:salvage})}
 catch(error){if(!salvage)console.warn('学习记录校验失败',error);return null}
}
function load(books,storage,localApp){
let localRaw,nativeRaw;
try{localRaw=storage?.getItem(progressKey)}catch(error){console.warn('无法读取浏览器记录',error)}
try{nativeRaw=localApp?.readProgress()}catch(error){console.warn('无法读取 Android 记录',error)}
const webRecord=readProgress(localRaw,books),nativeRecord=readProgress(nativeRaw,books);
const st=nativeRecord&&(!webRecord||(nativeRecord.revision||0)>(webRecord.revision||0))
 ?nativeRecord:webRecord||readProgress(localRaw,books,true)||readProgress(nativeRaw,books,true)||defaults();
if(localApp&&(webRecord||nativeRecord)){
 const snapshot=JSON.stringify(st);
 try{
  if(st!==webRecord||localRaw!==snapshot)storage.setItem(progressKey,snapshot);
 }catch(error){console.warn('无法同步浏览器记录',error)}
 try{
  if(st!==nativeRecord||nativeRaw!==snapshot)localApp.saveProgress(snapshot);
 }catch(error){console.warn('无法同步 Android 记录',error)}
}
return st;
}
function write(st,storage,localApp){
 const snapshot=JSON.stringify(st);let saved=false;
 try{storage.setItem(progressKey,snapshot);saved=true}catch(error){console.warn('浏览器记录写入失败',error)}
 if(localApp){
  try{saved=localApp.saveProgress(snapshot)||saved}catch(error){console.warn('Android 记录写入失败',error)}
 }
 return saved;
}
return {dateKey,load,write};
})();
