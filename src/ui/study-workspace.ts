import {focusPlan,focusKey,saveFocus,startFocus,type FocusRound} from '../core/practice-focus';
import {quoteGap} from '../core/practice-quote';
import {focusButtons,focusName} from './study-focus';
import {advance,authoredLesson,canReverse,dueBatch,lessonCards,lessons,milestones,newToday,sessionFor,type Lesson} from '../core/study';
import {type Checkpoint,decodeCheckpoint,encodeCheckpoint} from '../core/study-resume';
import {type Flashcard,type Rating,manualLanguage,readingLocation,readingSource,manualLanguages,progressKey,reviewCard,schedule,studyStats,toProgress} from '../core/flashcards';
import {readFlashcards,writeFlashcard,deleteFlashcard,isStudyStorageKey,catalogAvailable,platinumPreference,preferenceGet,preferenceRemove,preferenceSet} from '../private/profile-storage';
import {tr,uiEnglish} from './locale';
import {forgetCardCover} from './platinum-covers';
import {sprite} from './platinum-sprites';
import {createProgressButton} from './platinum-progress';
import {achievements,book,dailyProgress,drillKinds,lessonBook,say,shelf,shelfState} from './study-shelf';
import {examReady} from '../core/exam';
import {openExam} from './study-exam';
import {el,button,dateLabel,meter} from './study-elements';
import {listeningOptions} from './study-listening';
import {practiceCard,stopSpeech,type PracticeOptions} from './study-practice';
import {browse,deckPicker,report,type Filter} from './study-report';
import {studyPack} from './study-pack';
import {readingPatterns} from '../core/reading-patterns';

type Round=Checkpoint|FocusRound;
function focused(p:Round|undefined):p is FocusRound{return !!p&&'focus' in p;}
type Page='today'|'sets'|'browse'|'report';
interface Services {
 notice:(text:string)=>void;
 edit:(card?:Flashcard)=>void;
 sourceAvailable:(id:string)=>boolean;
 sourceLanguage:(id:string)=>string;
 openSource:(card:Flashcard)=>Promise<void>;
 openBook?:()=>void;
}
const resumeKey='study-round-v1';
export function studyWorkspace(view:HTMLDialogElement,{edit,notice,openSource,sourceAvailable,sourceLanguage,openBook}:Services){
 const catalog=shelfState();
 const listening=listeningOptions();
 const options:PracticeOptions={listening,direction:'forward',advanced:platinumPreference('pd-rating','0')==='1',typed:false,article:false,motion:false};
 let page:Page='today',filter:Filter='all',deck='';
 let browser={query:'',shown:0,scroll:0};
 let cards=new Map<string,Flashcard>(),drafts=new Map<string,Flashcard>();
 let savedRound:Checkpoint|undefined;
 let returnToText:(()=>void)|undefined;
 function exit(){
  const back=returnToText;
  returnToText=undefined;view.close();back?.();
 }
 let active:Round|undefined;
 const focusSeen=new Set<string>();
 let preview=false,fragment=false;
 let previous:{before?:Flashcard;after?:Flashcard;checkpoint:Round}|undefined;
 let badges:ReturnType<typeof milestones>=[];
 const all=()=>[...cards.values()];
 const available=()=>options.direction==='forward'?all():all().filter(canReverse);
 const lessonOf=(p?:Checkpoint)=>p?.lessonCode?lessons.find(l=>l.code===p.lessonCode):undefined;
 const nextAt=(rows:Flashcard[],now:number)=>{
  let min=Infinity;
  for(const c of rows){
   const {due}=schedule(c,options.direction);
   if(due>now)min=Math.min(min,due);
  }
  return Number.isFinite(min)?dateLabel(min):'';
 };
 function checkpoint(){
  if(!active||preview)return;
  try{
   if(focused(active)){
    const key=focusKey(active.focus,active.direction);
    if(active.round.queue.length)preferenceSet(key,saveFocus(active,cards));
    else preferenceRemove(key);
    return;
   }
   savedRound=active.round.queue.length?active:undefined;
   if(savedRound)preferenceSet(resumeKey,encodeCheckpoint(savedRound,Date.now()));
   else preferenceRemove(resumeKey);
  }catch{notice(say('Не удалось сохранить место в занятии.','Could not save your place.'));}
 }
 function lessonBatch(item:Lesson,now:number,left=catalog.limit-newToday(cards.values(),now)){
  return dueBatch(lessonCards(item,now).map(c=>cards.get(c.id)??c),now,5,left,options.direction);
 }
 function launchFocus(p:FocusRound){
  focusSeen.clear();
  resume(p);
 }
 function resume(p:Round,practice=false){
  stopSpeech();previous=undefined;active=p;preview=practice;options.direction=p.direction;
  if(focused(p)){
   for(const id of p.round.queue)focusSeen.add(id);
   for(const id of p.round.missed)focusSeen.add(id);
  }
  const lesson=lessonOf(p);
  drafts=new Map(lesson?lessonCards(lesson,Date.now()).map(c=>[c.id,c]):[]);
  checkpoint();showQuestion();
 }
 function start(rows:Flashcard[],item?:Lesson,index=0,practice=false){
  if(!rows.length){notice(say('Нет доступных карточек.','No cards available.'));return;}
  resume({round:sessionFor(rows),direction:options.direction,index,lessonCode:item?.code,deck:item?'':deck},practice);
 }
 function startLesson(item:Lesson){
  if(savedRound?.lessonCode===item.code&&savedRound.direction===options.direction){resume(savedRound);return;}
  start(lessonBatch(item,Date.now()),item);
 }
 function lessonSet(item:Lesson){
  return lessonCards(item,Date.now()).map(c=>cards.get(c.id)??c);
 }
 function testSet(items:Flashcard[],title:string){
  if(!examReady(items,options.direction))return;
  stopSpeech();
  openExam(items,title,options.direction);
 }
 function examButton(items:Flashcard[],title:string){
  return button(say('Мини-экзамен','Mini exam')+' · '+Math.min(items.length,10),()=>testSet(items,title),'pd-exam-start');
 }
 function refresh(target:Page='today'){
  try{
   cards=new Map(readFlashcards().map(c=>[c.id,c]));
   const rows=all();
   badges=milestones(rows);
   savedRound=decodeCheckpoint(preferenceGet(resumeKey),rows,Date.now());
   if(savedRound?.direction==='reverse'&&!catalogAvailable())savedRound=undefined;
   if(savedRound&&target==='today')options.direction=savedRound.direction;
  }catch{
   view.replaceChildren(el('p',tr('Не удалось прочитать сохранённые карточки. Данные не перезаписывались.')),button(tr('Закрыть'),()=>view.close()));
   return;
  }
  navigate(target);
 }
 function navigate(target:Page){
  const returning=target==='browse'&&page==='browse'&&!!active;
  if(!returning)browser={query:'',shown:0,scroll:0};
  delete view.dataset.fragment;
  stopSpeech();active=undefined;focusSeen.clear();preview=false;fragment=false;previous=undefined;drafts.clear();page=target;
  view.replaceChildren();view.scrollTop=0;
  top();
  const tabs=el('nav','','pd-study-nav');
  for(const [key,title,icon] of [
   ['today',say('Сегодня','Today'),'cards'],['sets',say('Наборы','Sets'),'library'],
   ['browse',say('Слова','Words'),'reader'],['report',say('Итоги','Stats'),'coverage'],
  ] as const){
   const b=button(title,()=>navigate(key));b.insertAdjacentHTML('afterbegin',sprite(icon));
   b.dataset.page=key;
   if(key===page)b.setAttribute('aria-current','page');
   tabs.append(b);
  }
  view.append(tabs);
  const rows=available(),now=Date.now(),direction=options.direction;
  if(deck&&!rows.some(c=>c.deck===deck))deck='';
  if(catalogAvailable()){
   const sides=el('div','','pd-direction');
   for(const [key,label] of [['forward',say('Слово → значение','Word → meaning')],['reverse',say('Значение → слово','Meaning → word')]] as const){
    const b=button(label,()=>{
     if(listening)listening.enabled=false;
     options.direction=key;
     if(key==='reverse'&&(catalog.kind==='grammar'||drillKinds.includes(catalog.kind)))catalog.kind='';
     catalog.page=0;
     navigate(page);
    });
    b.dataset.side=key;b.setAttribute('aria-pressed',String(direction===key&&!(direction==='forward'&&listening?.enabled)));sides.append(b);
   }
   if(listening){
    const listen=button(say('На слух','By ear'),()=>{
     options.direction='forward';listening.enabled=true;catalog.page=0;navigate(page);
    });
    listen.dataset.side='listening';listen.setAttribute('aria-pressed',String(direction==='forward'&&listening.enabled));
    sides.append(listen);
   }
   view.append(sides);
  }
  if(page==='today')today(rows,now);
  else if(page==='sets'){
   if(openBook)view.append(button(say('Слова из книги','Words from a book'),openBook,'pd-from-book'));
   if(catalogAvailable())view.append(studyPack(all(),name=>{
    deck=name;filter='all';options.direction='forward';refresh('browse');
    notice(say('Набор добавлен','Set added'));
   },readingPatterns,sourceLanguage));
   view.append(shelf(cards,badges,startLesson,true,now,catalog,direction,l=>testSet(lessonSet(l),l.title)));
  }
  else{
   view.append(deckPicker(rows,deck,name=>{deck=name;navigate(page);view.querySelector('summary')?.focus();}));
   const selected=rows.filter(c=>!deck||c.deck===deck);
   if(page==='browse'){
    view.append(focusButtons(selected,cards,direction,deck,launchFocus));
    // A partially studied catalogue topic only has its reviewed cards in
    // storage. Its exam is unlocked on the shelf once all slots are present.
    if(deck&&selected.every(c=>!authoredLesson(c))&&examReady(selected,direction))view.append(examButton(selected,deck));
    view.append(browse(selected,direction,now,filter,key=>{filter=key;navigate('browse');},
     (items,index)=>{browser.scroll=view.scrollTop;start(items,undefined,index,true);},
     items=>{browser.scroll=view.scrollTop;start(dueBatch(items,Date.now(),5,5,direction));},browser));
    if(returning)view.scrollTop=browser.scroll;
   }else view.append(report(selected,direction,now,sourceLanguage,c=>start([c],undefined,0,true),()=>navigate('today')),achievements(badges));
  }
  tabs.querySelector<HTMLButtonElement>('[aria-current]')?.focus({preventScroll:true});
 }
 function top(){
  const header=el('div','','pd-card-top'),title=el('h1',tr('Карточки слов'));
  const close=button('×',exit,'pd-exit');close.setAttribute('aria-label',tr('Закрыть'));
  if(active){
   header.append(button('‹ '+say('Назад','Back'),()=>fragment?view.close():navigate(page)));
   title.textContent=preview?say('Просмотр','Practice'):say('Занятие','Lesson');
   if(previous)header.append(button('↶ '+say('Отмена','Undo'),undo,'pd-undo'));
  }else header.append(title,button(tr('＋ Добавить слово'),()=>edit(),'pd-add-word'));
  header.append(close);view.append(header);
 }
 function today(rows:Flashcard[],now:number){
  const stats=studyStats(rows,now,options.direction),due=dueBatch(rows,now,5,5,options.direction);
  const hero=el('section','','pd-study-hero');
  const pending=savedRound?.direction===options.direction?savedRound:undefined;
  const next=nextAt(rows,now);
  const introduced=newToday(cards.values(),now);
  const left=Math.max(0,catalog.limit-introduced);
  const started=new Map<Lesson,number>();
  if(!pending&&!due.length&&left)for(const card of rows){
   const item=authoredLesson(card);
   if(item)started.set(item,Math.max(started.get(item)??0,card.createdAt));
  }
  const recent=[...started].sort((a,b)=>b[1]-a[1]).find(([l])=>lessonBatch(l,now,left).length)?.[0];
  const title=pending?lessonOf(pending)?.title||pending.deck||tr('Все наборы'):
   due.length?stats.due?tr('К повторению'):say('Новые слова','New words'):recent?.title||
    (rows.length?say('План выполнен','Up to date'):say('Выбери язык','Choose a language'));
  hero.append(el('small',say('Сегодня','Today')+'  /  '+new Date(now).toLocaleDateString(say('ru','en'),{day:'numeric',month:'long'})),
   el('h2',title));
  if(pending){
   const p=pending.round;
   hero.append(meter(p.answered,p.total,say('Пройдено','Completed')),
    button((p.replay?say('Разобрать ошибки','Retry misses'):say('Продолжить','Resume'))+' · '+p.answered+' / '+p.total,()=>resume(pending),'pd-card-primary pd-resume'));
  }else if(due.length){
   hero.append(button(say('Начать','Start')+' · '+due.length,()=>{deck='';start(due);},'pd-card-primary pd-start'));
  }else if(recent){
   hero.append(button(say('Продолжить','Continue')+' · '+lessonBatch(recent,now).length,()=>startLesson(recent),'pd-card-primary pd-start'));
  }else{
   hero.append(el('p',rows.length?say('Можно потренироваться без оценки.','You can practice without a rating.'):
    say('До 5 карточек за занятие. ','Up to 5 cards per round. ')+(Number.isFinite(catalog.limit)
      ?say('Новых из наборов в день · ','New from sets per day · ')+catalog.limit
      :say('Без дневного лимита новых слов.','No daily limit on new words.'))));
   if(rows.length)hero.append(button(say('Повторить без оценки','Practice without ratings'),()=>start(rows,undefined,0,true),'pd-card-primary'));
  }
  if(!stats.due&&next)hero.append(el('p',say('Следующее повторение · ','Next review · ')+next));
  const shelfArt=el('div','','pd-hero-books');shelfArt.append(book(1),book(2),book(0));hero.append(shelfArt);
  view.append(hero);
  if(cards.size){
   const summary=el('div','','pd-today-metrics');
   for(const [name,value,key] of [[tr('К повторению'),stats.due,'due'],[tr('Новые'),stats.newCards,'new'],[tr('Трудные'),stats.difficult,'hard'],[say('Оценки','Ratings'),stats.today,'report']] as const){
    const b=button('',()=>{deck='';if(key==='report')navigate('report');else{filter=key;navigate('browse');}});
    b.append(el('strong',String(value)),el('small',name));summary.append(b);
   }
   view.append(summary,focusButtons(rows,cards,options.direction,'',launchFocus));
  }
  const header=el('div','','pd-set-title');
  header.append(el('h2',say('Первые слова','First words')),button(say('Все наборы ›','All sets ›'),()=>navigate('sets')));
  const sets=el('div','','pd-first-sets');
  for(const l of lessons.slice(0,5)){
   const b=button('',()=>{
    if(lessonBatch(l,Date.now()).length)startLesson(l);
    else{catalog.language=l.language;catalog.query=catalog.kind=catalog.level='';catalog.page=0;navigate('sets');}
   });
   b.dataset.starter=l.code;
   b.append(lessonBook(l),el('span',l.title.split(' · ')[0]));sets.append(b);
  }
  const info=el('div','','pd-today-info');
  info.append(el('small',say('Новые из наборов · ','New from sets · ')+dailyProgress(introduced,catalog.limit)),createProgressButton(uiEnglish()));
  view.append(header,sets,info,el('p',tr('Введи слово и перевод через «Добавить слово» или выдели значение в словаре и нажми «В карточку».'),'pd-muted'));
 }
 function advanceRound(p:Round,id:string,miss:boolean,hard=false){
  const round=advance(p.round,id,miss,hard);
  if(focused(p)&&miss&&round.total===1)return {...round,replay:true,queue:[id]};
  return round;
 }
 function selfCheck(card:Flashcard,miss:boolean){
  if(!focused(active)||active.round.replay)return;
  previous={checkpoint:active};
  active={...active,early:active.early+1,index:0,round:advanceRound(active,card.id,miss)};
  checkpoint();showQuestion();
 }
 function grade(card:Flashcard,rating:Rating){
  if(!active||preview||active.round.replay)return;
  try{
   const before=cards.get(card.id),now=Date.now();
   if(!before&&newToday(cards.values(),now)>=catalog.limit){
    notice(say('Достигнут лимит новых. Измени его в наборах.','Daily limit reached. Adjust it in Sets.'));
    navigate('sets');return;
   }
   const after=reviewCard(card,rating,now,active.direction);
   if(!before)after.createdAt=now;
   if(progressKey(after.id))after.stats=toProgress(after)[5];
   const round=advanceRound(active,card.id,rating==='again',rating==='hard');
   writeFlashcard(after,before??null);cards.set(card.id,after);
   if(focused(active)&&savedRound?.direction===active.direction&&savedRound.round.queue.includes(card.id))savedRound=undefined;
   previous={before,after,checkpoint:active};
   active={...active,round,index:0};checkpoint();
   const prior=badges;badges=milestones(all());
   const earned=badges.filter((m,i)=>prior[i].count<m.goal&&m.count>=m.goal);
   if(earned.length)notice(say('Получено · ','Earned · ')+earned.map(m=>say(m.ru,m.en)).join(', '));
   showQuestion();
  }catch(e){notice(String(e));}
 }
 function undo(){
  if(!previous)return;
  try{
   const {after,before}=previous;
   if(after){
    if(before){writeFlashcard(before,after);cards.set(before.id,before);}
    else{deleteFlashcard(after.id,after);cards.delete(after.id);}
    if(focused(previous.checkpoint))savedRound=decodeCheckpoint(preferenceGet(resumeKey),all(),Date.now());
   }
   active=previous.checkpoint;previous=undefined;badges=milestones(all());checkpoint();
   notice(after?say('Оценка отменена','Rating undone'):say('Ответ отменён','Answer undone'));showQuestion(true);
  }catch(e){notice(String(e));}
 }
 function showQuestion(revealed=false){
  if(!active)return;
  stopSpeech();
  const {round,index}=active,lesson=lessonOf(active),id=round.queue[index];
  view.replaceChildren();view.scrollTop=0;top();
  if(!id){finished(active);return;}
  const card=cards.get(id)??drafts.get(id);
  if(!card){refresh();return;}
  const progress=el('div','','pd-card-progress');
  const focus=focused(active)?active:undefined;
  const early=focus&&!round.replay&&schedule(card,active.direction).due>focus.started;
  const gap=focus?.focus==='quotes'?quoteGap(card):undefined;
  if(focus?.focus==='quotes'&&!gap){refresh();return;}
  const text=preview?say('Без оценки','Ungraded'):round.replay?say('Ошибки · без оценки','Misses · ungraded'):
   focus?focusName(focus.focus)+(early?say(' · без оценки',' · ungraded'):''):
   options.direction==='forward'&&listening?.enabled?say('На слух','By ear'):
   authoredLesson(card)?.kind?say('Заполни пропуск','Fill the blank'):
   options.direction==='reverse'?say('Значение → слово','Meaning → word'):say('Слово → значение','Word → meaning');
  const current=preview?index+1:round.answered;
  progress.append(el('span',text,'pd-study-summary-current'),meter(current,round.total,text),
   el('span',round.replay?String(round.queue.length):current+' / '+round.total));
  const step=(delta:number)=>{
   if(!active)return;
   active={...active,index:(index+delta+round.queue.length)%round.queue.length};checkpoint();showQuestion();
  };
  const advancePreview=()=>{
   if(!active)return;
   if(preview){if(index+1===round.queue.length){if(fragment)view.close();else navigate(page);}else step(1);return;}
   active={...active,index:0,round:advance(round,card.id,false)};checkpoint();showQuestion();
  };
  const language=manualLanguage(card.sourceId)||sourceLanguage(card.sourceId);
  const {panel,focus:focusInput}=practiceCard(card,lesson?.title||card.sourceName,language,options,{
   gap,self:early?miss=>selfCheck(card,miss):undefined,
   listen:!gap&&listening&&options.direction==='forward'?()=>{listening.enabled=!listening.enabled;showQuestion();}:undefined,
   step:round.queue.length>1?step:undefined,
   grade:preview||round.replay||early?undefined:r=>grade(card,r),
   next:preview||round.replay?advancePreview:undefined,undo,notice,
  },revealed);
  view.append(progress,panel);
  if(cards.has(card.id)&&!round.replay&&!gap)view.append(cardFooter(card));
  focusInput();
 }
 function cardFooter(card:Flashcard){
  const footer=el('div','','pd-card-footer');
  const reading=readingLocation(card.sourceId);
  if(reading||!manualLanguage(card.sourceId)){
   const go=button(reading?tr('К тексту'):tr('К словарной статье'),()=>{
    if(!reading&&!sourceAvailable(card.sourceId)){notice(tr('Источник недоступен.'));return;}
    void openSource(card).then(()=>view.close()).catch(e=>notice(e instanceof Error?e.message:String(e)));
   });
   go.disabled=!reading&&!sourceAvailable(card.sourceId);footer.append(go);
  }
  if(reading?.pair){
   const b=reading.pair.other;
   const lang=manualLanguages.find(l=>l===b.language)??'other';
   const go=button(say('К переводу','Second text'),()=>{
    const ref=readingSource(lang,b.title,b.documentId,b.start,b.quote);
    void openSource({...card,...ref}).then(()=>view.close()).catch(e=>notice(e instanceof Error?e.message:String(e)));
   },'pd-other-source');
   go.title=b.title;footer.append(go);
  }
  if(fragment)return footer;
  const fixed=!!progressKey(card.id);
  if(!fixed)footer.append(button(tr('Изменить'),()=>edit(card)));
  footer.append(button(fixed?say('Сбросить прогресс карточки','Reset card progress'):tr('Удалить'),()=>{
   if(!confirm(fixed?say('Сбросить историю этой карточки?','Reset this card’s history?'):tr('Удалить эту карточку?')))return;
   try{deleteFlashcard(card.id,card);forgetCardCover(card.id);refresh(page);}catch(e){notice(String(e));}
  }));
  return footer;
 }
 function finished(p:Round){
  if(!preview&&!p.round.replay&&(!focused(p)||p.early<p.round.total))window.dispatchEvent(new Event('pd-session-complete'));
  const now=Date.now(),lesson=lessonOf(p),rows=available().filter(c=>!p.deck||p.deck===c.deck);
  const batch=focused(p)?focusPlan(rows,p.focus,p.direction,now,focusSeen).batch:
   lesson?lessonBatch(lesson,now):dueBatch(rows,now,5,5,p.direction);
  const next=nextAt(rows,now);
  const result=el('section','','pd-finished'),h=el('h2',say('Занятие завершено','Session complete'));
  h.tabIndex=-1;
  const hard=p.round.hard??0;
  result.append(lesson?lessonBook(lesson):book(3),h,el('p',say('Уверенно · ','Confident · ')+(p.round.total-p.round.missed.length-hard)+' / '+p.round.total,'pd-round-score'));
  if(focused(p)){
   result.append(el('p',focusName(p.focus)+' · '+say('С оценкой ','Rated ')+(p.round.total-p.early)+
    say(' · Без оценки ',' · Ungraded ')+p.early));
  }
  if(hard)result.append(el('p',tr('Трудно')+' · '+hard));
  if(next)result.append(el('p',say('Следующее повторение · ','Next review · ')+next));
  if(batch.length)result.append(button(say('Дальше · ','Next · ')+batch.length,()=>focused(p)?resume(startFocus(batch,p.focus,p.direction,Date.now(),p.deck)):start(batch,lesson),'pd-card-primary'));
  const full=lesson?lessonSet(lesson):p.deck&&rows.every(c=>!authoredLesson(c))?rows:[];
  if(!focused(p)&&examReady(full,p.direction))result.append(examButton(full,lesson?.title||p.deck!));
  if(lesson&&catalog.limit<=newToday(cards.values(),now))result.append(el('p',say('Лимит новых на сегодня исчерпан.','Daily new card limit reached.')));
  result.append(button(say('Сегодня','Today'),()=>navigate('today')),button(say('Выбрать набор','Choose a set'),()=>navigate('sets')));
  result.append(createProgressButton(uiEnglish()));
  view.append(result,achievements(badges));h.focus({preventScroll:true});
 }
 view.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const picker=view.querySelector<HTMLDetailsElement>('.pd-deck-picker[open]');
  if(picker){picker.open=false;picker.querySelector('summary')?.focus();}
  else if(active&&!fragment)navigate(page);else exit();
  e.preventDefault();e.stopPropagation();
 });
 view.addEventListener('close',()=>{if(!view.open)returnToText=undefined;stopSpeech();if(listening)listening.enabled=false;});
 window.addEventListener('pd-study-restored',()=>{if(view.open)refresh();});
 window.addEventListener('storage',e=>{if(view.open&&isStudyStorageKey(e.key))refresh();});
 return {
  startDeck(name:string,back?:()=>void){
   returnToText=back;
   deck=name;filter='all';options.direction='forward';
   options.motion=platinumPreference('pd-motion','1')==='1'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   view.dataset.motion=options.motion?'on':'off';
   if(!view.open)view.show();
   refresh('browse');
   if(savedRound?.deck===name&&!savedRound.lessonCode){
    resume(savedRound);
    return;
   }
   const rows=available().filter(c=>c.deck===name);
   const batch=dueBatch(rows,Date.now(),5,5);
   if(!batch.length&&rows.length){
    notice(say('На сегодня всё. Можно потренироваться без оценки.','All caught up. You can practise without ratings.'));
    return;
   }
   start(batch);
  },
  practiceFragment(rows:Flashcard[]){
   options.motion=platinumPreference('pd-motion','1')==='1'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   view.dataset.motion=options.motion?'on':'off';
   if(!view.open)view.show();
   cards=new Map(rows.map(c=>[c.id,c]));
   view.dataset.fragment='';
   options.direction='forward';fragment=true;start(rows,undefined,0,true);
  },
  get deck(){return page==='browse'||page==='report'?deck:'';},
  saved(card:Flashcard,existing:boolean){
   if(!existing){deck=card.deck;filter='all';options.direction='forward';}
   refresh('browse');
  },
  open(){
   options.motion=platinumPreference('pd-motion','1')==='1'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
   view.dataset.motion=options.motion?'on':'off';
   if(!view.open)view.show();
   refresh();
  },
 };
}
