const WordleafViews = (() => {
 const {esc}=DictionaryText;
const lines={menu:'M4 6h16M4 12h16M4 18h16',fuzzy:'M3 6q4-5 9 0t9 0 M3 12q4-5 9 0t9 0 M3 18q4-5 9 0t9 0',home:'M3 10l9-7 9 7v10h-6v-7H9v7H3z',books:'M3 4h4v16H3z M10 4h4v16h-4z M16 5l3-1 3 15-3 1z',review:'M4 9a8 8 0 1 1 0 7 M4 3v6h6 M12 7v5l3 2',search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',date:'M4 5h16v16H4z M8 3v5m8-5v5M4 10h16',sound:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8m3-11q7 7 0 14',book:'M2 5q6-2 10 2q4-4 10-2v14q-6-2-10 1q-5-3-10-1z M12 7v13',play:'M7 4l13 8-13 8z',settings:'M3 7h9m4 0h5M3 17h3m4 0h11 M12 4v6M7 14v6',sun:'M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2'};
const icon=k=>'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="'+lines[k]+'"/></svg>';
function volume(i,learned){
 const {name,total,title,edition,description,paper,ink,drawing}=books[i];
 const cta=learned>=total?'重新背诵':learned?'继续背诵':'开始背诵';
 return `<button class="volume" data-volume="${i}" style="--paper-color:${paper};--cover-ink:${ink}" aria-label="${esc(name)}，${cta}" aria-describedby="details-${i}">
 <span class="ribbon" aria-hidden="true"></span>
 <span class="leaf"><b>${title}</b><span class="blurb" id="details-${i}">${description}</span><span class="volume-progress">已学 ${learned.toLocaleString()} / ${total.toLocaleString()}</span><span class="volume-cta">${cta}</span></span>
 <span class="hinge" aria-hidden="true"><span class="coverface"><strong>${title}</strong><span class="edition">${edition}</span>
 <svg class="bookdrawing" viewBox="0 0 120 110" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${drawing}</svg>
 <span class="coverfoot"><i>Wordleaf</i><span>${total.toLocaleString()} 词条</span></span></span><span class="endpaper"></span></span></button>`
}
function bookGrid(cursor){
 return '<div class="shelf-grid">'+shelves.map(([title,description,ids,color])=>`<section class="shelf-group" style="--shelf-accent:${color}"><h2>${title}</h2><p>${description}</p><div class="plank">${ids.map(id=>volume(id,cursor[id]||0)).join('')}</div></section>`).join('')+'</div>'
}
const btn=(action,label,cl='primary')=>'<button class="'+cl+'" data-act="'+action+'">'+label+'</button>';
function resultRow(key,word,action,fuzzyId){
 const book=Number(key.split('-')[0]);
 const fuzzyAttribute=fuzzyId===undefined?'':' data-fuzzy-id="'+esc(fuzzyId)+'"';
 return '<article class="search-hit result-row" data-key="'+esc(key)+'"'+fuzzyAttribute+'><details><summary><b lang="en">'+esc(word.name)+'</b><small>'+esc(key.startsWith('api:')?'在线词典':books[book].level)+'</small><span class="short-gloss">'+esc(word.trans[0])+'</span></summary><div class="full-gloss"></div></details><div class="result-actions"><button class="iconbtn" data-say="'+esc(word.name)+'" aria-label="朗读 '+esc(word.name)+'">'+icon('sound')+'</button>'+action+'</div></article>';
}
return {icon,btn,bookGrid,resultRow};
})();
