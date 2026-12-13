const Dashboard=(()=>{
const {icon,btn}=WordleafViews;
const {dateKey}=ProgressState;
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
const {esc}=DictionaryText;
function dailyWord(){
 const [word,ipa,meaning,example]=pick();
 return `<article class="item daily-word"><small>每日一词</small><h2>${word} ${btn('dailySound',icon('sound'),'iconbtn')}</h2>
 <p>/${ipa}/　${meaning}</p><p lang="en">${example}</p></article>`;
}
function headword(word){
 const ipa=word.usphone||word.ukphone;
 return `<strong class="focus-word" lang="en">${esc(word.name)}</strong>`+
  (ipa?`<span class="phonetic">/${esc(ipa)}/</span>`:'');
}
function period(hour){
 return hour<5||hour>=20?'night':hour<10?'dawn':hour<17?'day':'dusk';
}
function render(st,now=new Date()){
 const book=books[st.selected],cursor=st.cursor[st.selected]||0;
 const done=st.days[dateKey(now)]||0,percent=Math.min(100,Math.round(done/st.goal*100));
 const due=Object.values(st.due).filter(e=>e.at<=now).length;
 const finished=cursor>=book.total;
 const greeting={dawn:'早上好',day:'日安',dusk:'傍晚好',night:'晚上好'}[period(now.getHours())];
 return `<section class="practice">
 <div class="welcome">
 <h1>${greeting}</h1>
 <div class="pace">
 <button data-act="goal" aria-label="调整目标，今日已学 ${done} 词，目标 ${st.goal} 词">
 <span class="arc" role="progressbar" aria-label="每日目标完成进度" aria-valuenow="${percent}" style="--progress:${percent}%"></span>
 今日新学 <b>${done} / ${st.goal}</b></button>
 <a href="#review">待复习 <b>${due}</b> ›</a></div>
 </div>
 <div class="launch">
 <a href="#books">${icon('book')}${book.name} <span>›</span></a>
 ${btn(finished?'restart':'learn',finished?'重新学习':cursor?'继续学习':'开始学习')}
 </div></section>`;
}
return {render,period,pick,dailyWord,headword};
})();
