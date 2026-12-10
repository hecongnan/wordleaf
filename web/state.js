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
 if(st!==nativeRecord||nativeRaw!==snapshot)writeSnapshot(snapshot,storage,localApp);
 else if(st!==webRecord||localRaw!==snapshot)writeSnapshot(snapshot,storage);
}
return st;
}
function writeSnapshot(snapshot,storage,localApp){
 if(localApp){
  try{
   if(!localApp.saveProgress(snapshot)){
    console.warn('Android 记录写入失败');
    return false;
   }
  }catch(error){console.warn('Android 记录写入失败',error);return false}
 }
 try{storage.setItem(progressKey,snapshot);return true}
 catch(error){console.warn('浏览器记录写入失败',error);return !!localApp}
}
function write(st,storage,localApp){
 return writeSnapshot(JSON.stringify(st),storage,localApp);
}
return {dateKey,load,write};
})();
