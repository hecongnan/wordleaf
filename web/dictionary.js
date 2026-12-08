const DictionaryText = (() => {
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hasChinese=text=>/[\u3400-\u9fff]/.test(text);
const originPattern=/[A-Za-z]\s*的?(?:ing形式|过去|现在分词|三单|第三人称|第二人称|复数|比较级|最高级|缩写|变形|变体|所有格|宾格|反身代词)/;
const formPattern=/^(?:亦?作|也作|等于|亦称作|全称|简写为?|过去式|过去分词|现在分词|复数|名词|形容词|副词|动词|异体字)\s*[A-Za-z]/;
const inlineTerm=/([\u3400-\u9fff；;）)])\s*(?=[A-Za-z][A-Za-z '’-]*[：:])/g;
function definitionRows(word){
 const senses=[], related=[];
 // Older backups can have several related entries glued to a single sense.
 for(const raw of word.trans){
  const separatePos=raw.replace(/([\u3400-\u9fff）)\]】>；;。，])\s*(?=(?:abbr|adj|adv|vt|vi|v|n|prep|conj|pron|interj|int|aux|num)\.)/g,'$1\n');
  const lines=separatePos.replace(inlineTerm,'$1\n').split('\n');
  for(const line of lines){
   const text=line.trim().replace(/[；;]$/,'');
   if(!text)continue;
   const match=text.match(/^([A-Za-z][^：:]*?)[：:]\s*(.+)$/);
   if(match && !word.online && !/^[a-z]+\.\s/i.test(match[1]) && /^[A-Za-z][A-Za-z ’'-]*$/.test(match[1]) && hasChinese(match[2])){
    related.push('<span class="gloss-row"><strong lang="en">'+esc(match[1])+'</strong>　'+esc(match[2].replace(/\|/g,'、'))+'</span>');
   }else{
    const notes=[];
    const meaning=text.replace(/[（(\[]([^()（）\[\]]+)[）)\]]/g,(whole,inner)=>{
     const note=inner.trim();
     if(!formPattern.test(note)&&!originPattern.test(note))return whole;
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
const posPrefix=/^\s*((?:abbr|adj|adv|art|aux|conj|det|interj|int|num|part|prep|pron|vt|vi|v|n)\.)\s+(\S[\s\S]*)$/i;
function splitPosPrefix(text){
 const value=String(text??'').trim();
 const match=value.match(posPrefix);
 return match?{prefix:match[1],body:match[2].trim()}:{prefix:'',body:value};
}
function utf8Size(text){
 let bytes=0;
 for(const char of text){
  const code=char.codePointAt(0);
  bytes+=code<128?1:code<2048?2:code<65536?3:4;
 }
 return bytes;
}
function translationPieces(text){
 const source=String(text??'').trim();
 if(!source)return [];
 const pieces=[];
 let piece='',bytes=0;
 const pushPiece=()=>{
  const trimmed=piece.trim();
  if(trimmed){
   if(pieces.length===5)return false;
   pieces.push(trimmed);
  }
  piece='';bytes=0;
  return true;
 };
 for(const token of source.match(/\S+|\s+/g)){
  const size=utf8Size(token);
  if(/^\s+$/.test(token)){
   if(!piece)continue;
   if(bytes+size>450){if(!pushPiece())return [];continue}
   piece+=token;bytes+=size;
   continue;
  }
  if(size<=450){
   if(piece&&bytes+size>450){if(!pushPiece())return []}
   piece+=token;bytes+=size;
   continue;
  }
  for(const char of token){
   const charSize=utf8Size(char);
   if(bytes+charSize>450){if(!pushPiece())return []}
   piece+=char;bytes+=charSize;
  }
 }
 if(piece.trim()){
  if(pieces.length===5)return [];
  pieces.push(piece.trim());
 }
 return pieces;
}
const onlineLabels={noun:'n.',verb:'v.',adjective:'adj.',adverb:'adv.',preposition:'prep.',pronoun:'pron.',conjunction:'conj.',interjection:'interj.',exclamation:'interj.',determiner:'det.',numeral:'num.',article:'art.',particle:'part.'};
function parseOnlineEntry(query,data){
 if(!Array.isArray(data))return null;
 const trans=new Set();
 let phonetic='',example='';
 for(const entry of data){
  if(!entry||typeof entry!=='object')continue;
  if(!phonetic&&typeof entry.phonetic==='string'&&entry.phonetic.trim())phonetic=entry.phonetic.trim();
  if(!phonetic&&Array.isArray(entry.phonetics)){
   const item=entry.phonetics.find(p=>typeof p?.text==='string'&&p.text.trim());
   if(item)phonetic=item.text.trim();
  }
  for(const meaning of Array.isArray(entry.meanings)?entry.meanings:[]){
   const pos=typeof meaning?.partOfSpeech==='string'?meaning.partOfSpeech.trim().toLowerCase():'';
   const prefix=Object.prototype.hasOwnProperty.call(onlineLabels,pos)?onlineLabels[pos]:'';
   for(const item of Array.isArray(meaning?.definitions)?meaning.definitions:[]){
    const definition=typeof item?.definition==='string'?item.definition.trim():'';
    if(!definition)continue;
    trans.add((prefix?prefix+' ':'')+definition);
    if(!example&&typeof item.example==='string'&&item.example.trim())example=item.example.trim();
   }
  }
 }
 if(!trans.size)return null;
 const word={name:query,trans:[...trans].slice(0,512),ukphone:phonetic.replace(/^\/|\/$/g,''),online:true};
 if(example)word.example=[example,''];
 return word;
}
return {esc,definitionRows,hasChinese,splitPosPrefix,translationPieces,parseOnlineEntry};
})();
