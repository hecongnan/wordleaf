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
function translationPieces(text){
 const pieces=[];
 let piece='',bytes=0;
 for(const char of text){
  const size=char.codePointAt(0)<128?1:char.codePointAt(0)<2048?2:char.codePointAt(0)<65536?3:4;
  if(bytes+size>450){pieces.push(piece);piece='';bytes=0}
  if(pieces.length===5)return [];
  piece+=char;bytes+=size;
 }
 if(piece.trim())pieces.push(piece);
 return pieces;
}
return {esc,definitionRows,hasChinese,translationPieces};
})();
