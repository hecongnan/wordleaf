function createBackupUI({storage,localApp,dialog,show,notify,clearToast,loadBook,lookupWord,render,getProgress,replaceProgress}){
const $=selector=>document.querySelector(selector);
const {dateKey}=ProgressState,{esc}=DictionaryText,{btn}=WordleafViews;
const undoKey='wordleaf-before-import';
const undoLifetime=24*60*60*1000;
function undoSnapshot(){
 const text=storage?.getItem(undoKey);
 if(!text)return null;
 try{
  const age=Date.now()-Date.parse(JSON.parse(text)?.exportedAt);
  if(Number.isFinite(age)&&age>=0&&age<undoLifetime)return text;
 }catch(error){console.warn('导入撤销记录已损坏，将自动清理',error)}
 try{storage.removeItem(undoKey)}catch(error){console.warn('无法清理导入撤销记录',error)}
 return null;
}
try{undoSnapshot()}catch(error){console.warn('无法读取导入撤销记录',error)}
function indexedEntries(snapshot){
 return [...Object.entries(snapshot.due).map(([key,entry])=>({key,entry})),
  ...Object.values(snapshot.fuzzy).map(entry=>({key:entry.key,entry}))];
}
async function compactImportedProgress(snapshot){
 const entries=indexedEntries(snapshot).filter(({key})=>!key.startsWith('api:'));
 const ids=new Set(entries.map(({key})=>Number(key.split('-')[0])));
 await Promise.all([...ids].map(book=>loadBook(book).catch(error=>console.warn('无法压缩词条记录',error))));
 for(const {key,entry} of entries){
  if(lookupWord(key)?.name===entry.word.name)entry.word={name:entry.word.name};
 }
}
async function portableBackup(){
 const snapshot=ProgressBackup.clean(getProgress(),books,{compact:true});
 const entries=indexedEntries(snapshot);
 const ids=new Set(entries.filter(({entry})=>!entry.word.trans).map(({key})=>Number(key.split('-')[0])));
 await Promise.all([...ids].map(loadBook));
 for(const {key,entry} of entries){
  if(!entry.word.trans){
   const word=lookupWord(key,entry.word);
   if(!word)throw Error('部分词条无法定位，未能导出完整备份。');
   entry.word=word;
  }
 }
 return ProgressBackup.encode(snapshot,books);
}
let importPreview;
function backupMenu(message=''){
 importPreview=null;
 let undo=false;try{undo=!!undoSnapshot()}catch(error){console.warn('无法读取导入撤销记录',error)}
 show('<h2>学习记录备份</h2><p>导出到文件，可在换机或重新安装后恢复进度。</p><div class="actions">'+
  btn('exportProgress','导出备份')+btn('importProgress','选择备份文件','outline')+
  (undo?btn('undoProgress','恢复到上次导入前','soft'):'')+'</div><input id="backup-file" type="file" accept=".json,application/json" hidden><p role="status" id="backup-status"></p>');
 $('#backup-status').textContent=message;
 $('#backup-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
   if(file.size>ProgressBackup.limit)throw Error('文件超过 32 MB。');
   const data=await file.text();
   if(e.target.isConnected&&dialog.open)previewBackup(data);
  }catch(error){backupMenu(error.message)}
 };
}
function previewBackup(text,undo=false){
 try{
  const {date,progress}=ProgressBackup.decode(text,books);
  importPreview={progress,undo};
  const counts=Object.entries(progress.cursor).map(([index,n])=>'<li>'+esc(books[index].name)+' · '+n+' / '+books[index].total+'</li>').join('');
  show('<h2>'+ (undo?'恢复导入前的记录':'导入备份预览')+'</h2><small>'+esc(new Date(date).toLocaleString())+'</small><p>当前词书：'+esc(books[progress.selected].name)+'。每日目标 '+progress.goal+' 词。</p><ul>'+counts+'</ul><p>历史收藏 '+Object.keys(progress.saved).length+' 词 · 模糊单词 '+Object.keys(progress.fuzzy).length+' 词 · 复习计划 '+Object.keys(progress.due).length+' 词</p><p>确认后将替换本机学习记录。</p><div class="actions">'+btn('applyProgress','确认恢复')+btn('backup','取消','outline')+'</div>');
 }catch(error){backupMenu(error.message)}
}
async function applyBackup(control){
 if(!importPreview)return;
 const preview=importPreview,{progress,undo}=preview;
 control.disabled=true;
 try{
  await compactImportedProgress(progress);
  if(!dialog.open||!control.isConnected||importPreview!==preview)return;
  const old=getProgress();
  if(!undo&&!importPreview.withoutUndo){
   try{storage.setItem(undoKey,ProgressBackup.encode(old,books))}
   catch(error){
    console.warn('无法创建导入撤销记录',error);
    importPreview.withoutUndo=true;
    show('<h2>无法保存撤销记录</h2><p>继续导入会覆盖当前学习记录。这次导入无法在应用内撤销。</p><div class="actions">'+
     btn('applyProgress','继续覆盖')+btn('backup','取消','outline')+'</div>');
    return;
   }
  }
  if(!replaceProgress(progress))throw Error('写入失败，已保留当前进度。');
  if(undo||importPreview.withoutUndo){try{storage.removeItem(undoKey)}catch(error){console.warn('无法清理撤销记录',error)}}
  clearToast?.();
  importPreview=null;render();backupMenu('学习记录已恢复。')
 }catch(error){backupMenu('未完成恢复：'+error.message)}
 finally{control.disabled=false}
}
async function perform(control,action){
 try{
  if(action==='exportProgress'){
   control.disabled=true;
   let data;
   try{data=await portableBackup()}finally{control.disabled=false}
   if(data.length>ProgressBackup.limit||ProgressBackup.byteLength(data)>ProgressBackup.limit)throw Error('备份超过 32 MB。');
   const name='Wordleaf-'+dateKey()+'.json';
   if(localApp?.exportBackup){localApp.exportBackup(data,name);return}
   const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
   const status=$('#backup-status');if(status)status.textContent='已发起备份下载';else notify('已发起备份下载');
  }
  if(action==='importProgress'){$('#backup-file').click()}
  if(action==='undoProgress'){const snapshot=undoSnapshot();if(snapshot)previewBackup(snapshot,true);else backupMenu('导入撤销记录已过期或不可用。')}
  if(action==='applyProgress')await applyBackup(control)
 }catch(error){backupMenu(error.message)}
}
return {
 menu:backupMenu,
 handle(control,action){
  if(!['exportProgress','importProgress','undoProgress','applyProgress'].includes(action))return false;
  perform(control,action);
  return true;
 }
};
}
