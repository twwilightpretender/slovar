import {type Flashcard,type Direction,difficult,forgottenToday,isDue,isNew,manualLanguage,schedule,studyStats,localDay} from '../core/flashcards';
import {tr,uiEnglish} from './locale';
import {languages} from './library-meta';
import {say,normalized} from './study-shelf';
import {button,el,dateLabel} from './study-elements';
import {createProgressButton} from './platinum-progress';
import {ankiExport} from './study-anki';

export type Filter='due'|'all'|'hard'|'forgotten'|'new';
export interface BrowseState {query:string;shown:number;scroll:number}
export function deckPicker(cards:Flashcard[],deck:string,pick:(name:string)=>void){
 const picker=el('details','','pd-deck-picker'),summary=el('summary','','pd-deck-picker-current');
 summary.append(el('span',deck||tr('Все наборы'),deck?'pd-value':'pd-ui-label'),el('span','⌄'));
 summary.setAttribute('aria-label',tr('Набор карточек')+' · '+summary.textContent);
 const counts=new Map<string,number>();
 for(const c of cards)counts.set(c.deck,(counts.get(c.deck)||0)+1);
 const choices=el('div','','pd-deck-picker-list');
 const rows:[string,number][]=[['',cards.length],...[...counts].sort(([a],[b])=>a.localeCompare(b))];
 for(const [name,count] of rows){
  const b=button('',()=>pick(name),'pd-deck-option');
  b.dataset.deckValue=name;b.setAttribute('aria-pressed',String(name===deck));
  b.append(el('span',name||tr('Все наборы')),el('small',String(count)));choices.append(b);
 }
 picker.append(summary,choices);return picker;
}

export function browse(cards:Flashcard[],direction:Direction,now:number,filter:Filter,select:(f:Filter)=>void,
 start:(rows:Flashcard[],index:number)=>void,study:(rows:Flashcard[])=>void,state:BrowseState){
 const panel=el('section','','pd-browse');
 const tabs=el('div','','pd-study-tabs');
 const rows:Record<Filter,Flashcard[]>={
  all:cards,due:cards.filter(c=>isDue(c,now,direction)),hard:cards.filter(c=>difficult(c,direction)),
  forgotten:cards.filter(c=>forgottenToday(c,now)),new:cards.filter(c=>isNew(c,direction)),
 };
 for(const [key,name] of [['all','Все'],['due','К повторению'],['new','Новые'],['hard','Трудные'],['forgotten','Забытые сегодня']] as const){
  const tab=button(tr(name),()=>select(key));
  tab.dataset.studyMode=key;tab.setAttribute('aria-pressed',String(filter===key));
  tab.append(el('small',String(rows[key].length)));tabs.append(tab);
 }
 const query=el('input');query.type='search';query.maxLength=80;
 query.value=state.query;
 query.placeholder=say('Слово или значение','Word or definition');query.setAttribute('aria-label',query.placeholder);
 const actions=el('div','','pd-card-actions'),exportArea=el('div'),list=el('div','','pd-card-list');
 const sorted=rows[filter].slice().sort((a,b)=>a.front.localeCompare(b.front));
 function draw(){
  const q=normalized(query.value.trim());
  const matches=q?sorted.filter(c=>normalized(c.front+' '+c.back).includes(q)):sorted;
  actions.replaceChildren();exportArea.replaceChildren();list.replaceChildren();
  if(!matches.length){
   list.append(el('p',q?say('По запросу ничего не найдено.','No matching cards.'):tr('В этом режиме нет карточек.'),'pd-muted'));return;
  }
  if(!q&&(filter==='due'||filter==='all'||filter==='new')&&(rows.due.length||rows.new.length))
   actions.append(button(say('Учить набор','Study deck'),()=>study(rows[filter]),'pd-card-primary'));
  actions.append(button(say('Без оценки · ','Practice · ')+matches.length,()=>start(matches,0)));
  const anki=ankiExport(matches);
  actions.append(anki.trigger);exportArea.append(anki.panel);
  let shown=0;
  function more(){
   const end=Math.min(matches.length,Math.max(shown+30,state.shown));
   for(;shown<end;shown++){
    const i=shown,c=matches[i];
    const b=button('',()=>start(matches,i),'pd-word-row');
    const due=schedule(c,direction).due;
    b.append(el('strong',c.front),el('span',c.back),el('small',isNew(c,direction)?say('Новое','New'):due<=now?tr('К повторению'):dateLabel(due)));
    list.append(b);
   }
   state.shown=shown;
   if(end<matches.length){
    const show=button(say('Показать ещё','Show more'),()=>{show.remove();more();});
    list.append(show);
   }
  }
  more();
 }
 query.oninput=()=>{state.query=query.value;state.shown=0;draw();};
 query.onkeydown=e=>{
  if(e.key==='Escape'&&query.value&&!e.isComposing){
   e.preventDefault();e.stopPropagation();query.value='';query.dispatchEvent(new Event('input'));
  }
 };
 draw();
 panel.append(tabs,query,actions,exportArea,list);
 return panel;
}

export function report(cards:Flashcard[],direction:Direction,now:number,sourceLanguage:(id:string)=>string,practice:(c:Flashcard)=>void,openToday:()=>void){
 const panel=el('section','','pd-report');
 const stat=studyStats(cards,now,direction),grid=el('div','','pd-study-stats');
 const label=say('Ответы без «Не помню»','Successful recalls');
 if(stat.accuracy===null){
  const first=el('section','','pd-empty-report');
  first.append(el('h2',say('Итоги появятся после первой оценки','Your first rating will unlock these results')),
   el('p',cards.length?say('Карточек в подборке · ','Cards in this selection · ')+cards.length:
    say('Выбери язык в разделе «Сегодня» и оцени первый ответ.','Choose a language in Today and rate your first answer.')),
   button(say('Перейти к занятию','Go to today’s practice'),openToday,'pd-card-primary'));
  panel.append(first,createProgressButton(uiEnglish()));
  return panel;
 }
 for(const [name,value] of [[tr('Всего карточек'),stat.total],[tr('К повторению'),stat.due],[tr('Повторений сегодня'),stat.today],[label,stat.accuracy+'%'],[tr('Серия дней'),stat.streak],[tr('Трудные'),stat.difficult]]){
  const box=el('div');box.append(el('small',String(name)),el('strong',String(value)));
  if(name===label)box.append(el('small',stat.remembered+' / '+(stat.remembered+stat.forgotten)));
  grid.append(box);
 }
 const how=el('details');
 how.append(el('summary',say('Как считаем','How we count')),el('p',say(
  'Доля за всё время по обоим направлениям. Учитываем «Помню», «Хорошо», «Легко» и «Трудно». «Не помню» и «Снова» считаем ошибками. Дни занятий общие, а сроки и трудные слова зависят от выбранного направления.',
  'All-time ratings in both directions. Remembered, Good, Easy and Hard count as recalls. Forgot and Again count as misses. Study days include both directions. Due dates and difficult words depend on your direction.')));
 panel.append(grid,how,createProgressButton(uiEnglish()));
 const timeline=el('div','','pd-week');
 const totals=new Map<string,number>();
 for(const card of cards)for(const [date,good,bad] of card.stats?.days??[])totals.set(date,(totals.get(date)??0)+good+bad);
 const week=Array.from({length:7},(_,i)=>{
  const d=new Date(now);d.setDate(d.getDate()-6+i);
  return {date:d.toLocaleDateString(say('ru','en'),{weekday:'short'}),total:totals.get(localDay(+d))||0};
 });
 const max=Math.max(1,...week.map(d=>d.total));
 for(const day of week){
  const block=el('div'),bar=el('i');bar.style.height=day.total/max*62+'px';
  block.append(el('strong',String(day.total)),bar,el('small',day.date));timeline.append(block);
 }
 panel.append(el('h2',say('Повторения за неделю','Reviews this week')));
 if(week.some(d=>d.total))panel.append(timeline);
 else panel.append(el('p',say('За последние 7 дней повторений не было.','No reviews in the past 7 days.'),'pd-muted'));
 const hard=cards.filter(c=>difficult(c,direction)).sort((a,b)=>(b.stats?.forgotten||0)-(a.stats?.forgotten||0)).slice(0,10);
 if(hard.length){
  const section=el('section','','pd-study-breakdown');section.append(el('h2',tr('Трудные слова')));
  for(const c of hard)section.append(button(c.front+' · '+(c.stats?.forgotten||0)+tr(' забыто'),()=>practice(c)));
  panel.append(section);
 }
 const byDeck=new Map<string,Flashcard[]>(),byLang=new Map<string,Flashcard[]>();
 for(const c of cards){
  const code=manualLanguage(c.sourceId)||sourceLanguage(c.sourceId);
  const lang=tr(code==='grc'?'Древнегреческий':languages[code]||languages.other);
  for(const [map,key] of [[byDeck,c.deck],[byLang,lang]] as const){
   const group=map.get(key)||[];group.push(c);map.set(key,group);
  }
 }
 for(const [title,groups] of [[tr('По наборам'),byDeck],[tr('По языкам'),byLang]] as const){
  if(!groups.size)continue;
  const section=el('section','','pd-study-breakdown');section.append(el('h2',title));
  for(const [name,items] of groups){
   const st=studyStats(items,now,direction);const row=el('p');
   row.append(el('span',name),el('small',st.total+tr(' карточек · ')+st.due+tr(' к повторению · ')+(st.accuracy===null?'—':st.accuracy+say('% успешных · ','% recalled · ')+st.remembered+'/'+(st.remembered+st.forgotten))));
   section.append(row);
  }
  panel.append(section);
 }
 panel.append(el('small',say('История охватывает до 21 дня занятий в тематических наборах и до 90 в личных и стартовых. Итоги включают все оценки.','Daily history covers up to 21 study days for topic sets and 90 for personal and starter cards. Totals include all ratings.')));
 return panel;
}
