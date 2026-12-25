import {isDue,reviewCard,type Flashcard} from '../core/flashcards';
import {coursePosition,durationPlan,encodeTutor,languages,lengths,markChapter,passExam,readTutor,
 rememberResult,replay,targets,tutorKey,type TutorState} from '../core/tutor-plan';
import {checkExercise,makeExercise} from '../core/tutor-exercises';
import {readFlashcards,writeFlashcard} from '../private/profile-storage';
import {readerStorage} from './reader-storage';
import {cardSelection,listBooks,loadCourse,type Course,type CourseBook,type CourseChapter} from './tutor-books';
import {batch,sourceBook,tasks,type Task} from './tutor-session';
import {findExamples} from './tutor-examples';
import {sampleCourse,sampleName} from './tutor-samples';
import {chapterTools} from './coverage';
import {marks} from './book-words';
import {coatIcon,coatId} from './cat-coat';
import {button,el,meter} from './study-elements';
import './tutor.css';

type Visit=(docId?:string,offset?:number,quote?:string)=>Promise<boolean>;
const sample=':sample',cardsOnly=':cards';
const languageNames={en:['Английский','English'],de:['Немецкий','German'],fr:['Французский','French']};
const percent=(n:number)=>Math.round(n*10)/10+'%';

export async function openTutor(launcher:HTMLDialogElement,en:boolean,visit:Visit,refresh:()=>void){
 if(!launcher.open||document.getElementById('pd-tutor'))return;
 const t=(ru:string,eng:string)=>en?eng:ru;
 const dlg=el('dialog'),body=el('div','','tt-body'),head=el('header'),status=el('p','','tt-status');
 dlg.id='pd-tutor';dlg.lang=en?'en':'ru';dlg.setAttribute('aria-labelledby','tt-title');
 const h=el('h2',t('Личный преподаватель','Personal tutor'));h.id='tt-title';
 const close=button('×',()=>dlg.close(),'tt-close');
 close.setAttribute('aria-label',t('Закрыть','Close'));status.setAttribute('role','status');
 const home=button('← '+t('План','Plan'),()=>void render(),'tt-back');
 head.append(home,h,close);dlg.append(head,status,body);document.body.append(dlg);dlg.showModal();
 let work=new AbortController(),revision=0,dirty=false,storageOK=true;
 let data=readTutor(null),cards:Flashcard[]=[],books:CourseBook[]=[],course:Course|undefined;
 let pool:Task[]=[],chapter:CourseChapter|undefined;
 const cancel=()=>{work.abort();work=new AbortController();return ++revision;};
 const quit=()=>dlg.close();
 launcher.addEventListener('close',quit,{once:true});
 dlg.addEventListener('close',()=>{
  cancel();launcher.removeEventListener('close',quit);dlg.remove();refresh();
  if(launcher.open)launcher.querySelector<HTMLButtonElement>('#pd-tutor-open')?.focus({preventScroll:true});
 },{once:true});
 function report(message:string){status.textContent=message;}
 const noSave=()=>report(t('Не удалось сохранить прогресс. Проверь место в хранилище.','Progress could not be saved. Check available storage.'));
 function read(){
  try{return readTutor(readerStorage.getItem(tutorKey));}
  catch{storageOK=false;noSave();return readTutor(null);}
 }
 data=read();
 // Re-read before each change so other lessons or another tab keep their
 // bookmarks. Writes contain only settings, word keys and chapter IDs.
 function save(change:(state:TutorState)=>void=()=>{}){
  const next=storageOK?read():data;
  Object.assign(next,{language:data.language,minutes:data.minutes,book:data.book,goal:data.goal});
  change(next);data=next;
  try{
   if(!storageOK)throw Error();
   readerStorage.setItem(tutorKey,encodeTutor(data));
  }catch{storageOK=false;noSave();}
 }
 function control(id:string,label:string,click:()=>void,primary=false){
  const b=button(label,click,primary?'tt-primary':'');b.id=id;return b;
 }
 function labelled(title:string,control:HTMLElement){
  const l=el('label');l.append(el('span',title),control);return l;
 }
 function panel(...children:HTMLElement[]){
  const p=el('section','','tt-panel');p.append(...children);return p;
 }
 const note=(s:string)=>el('p',s,'tt-note');
 const choice=()=>books.find(b=>b.id===data.book);
 const position=(s=data)=>coursePosition(s,s.book,s.language);
 const title=()=>choice()?.title??(data.book===sample?sampleName(data.language):t('Мои карточки','My cards'));
 const catName=()=>{try{return readerStorage.getItem('pd-cat-name')?.trim().slice(0,40);}catch{return '';}};
 const cat=catName()||t('Кот','Cat');
 const coat=coatId(launcher.querySelector<HTMLElement>('.pd-desk')?.dataset.coat);
 function mentor(text:string){
  const row=el('div','','tt-mentor'),label=el('div');
  label.append(el('b',cat),el('p',text));
  row.append(coatIcon(coat),label);
  return row;
 }
 function renderPage(page:HTMLElement,top=false){
  home.hidden=top;body.replaceChildren(page);dlg.scrollTop=0;body.scrollTop=0;
  if(storageOK)report('');
 }
 function fail(){
  renderPage(panel(el('h3',t('Не удалось открыть занятие','Could not open lesson')),
   note(t('Проверь, что книга сохранена и хранилище доступно.','Check that the book is saved and storage is available.')),
   button(t('Повторить','Try again'),()=>void start())));
 }
 async function start(){
  try{books=await listBooks();}
  catch{report(t('Не удалось прочитать список книг.','Unable to read the book list.'));}
  if(!dlg.open)return;
  if(!choice()&&![cardsOnly,sample].includes(data.book)){
   data.book=books[0]?.id??sample;
   if(books[0]?.lang)data.language=books[0].lang as TutorState['language'];
  }
  await render();
 }
 async function render(){
  const rev=cancel(),signal=work.signal;
  const page=el('div','','tt-plan'),sidebar=el('section','','tt-settings'),main=el('section','','tt-main');
  const booksEl=el('select');booksEl.id='tutor-book';
  for(const book of books)booksEl.add(new Option(book.title,book.id));
  booksEl.add(new Option(t('Рассказ · ','Sample · ')+sampleName(data.language),sample));
  booksEl.add(new Option(t('Только мои карточки','My cards only'),cardsOnly));
  booksEl.value=data.book;
  const langEl=el('select');langEl.id='tutor-language';
  for(const code of languages)langEl.add(new Option(languageNames[code][+en],code));
  langEl.value=data.language;
  booksEl.onchange=()=>{
   data.book=booksEl.value;
   if(choice()?.lang)data.language=choice()!.lang as TutorState['language'];
   save();void render();
  };
  langEl.onchange=()=>{data.language=langEl.value as TutorState['language'];save();void render();};
  const heading=t('Сколько есть времени?','How much time do you have?');
  const lengthsEl=el('div','','tt-buttons');lengthsEl.setAttribute('role','group');lengthsEl.setAttribute('aria-label',heading);
  const draws=()=>{for(const b of lengthsEl.querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.minutes)===data.minutes));};
  let ready=false;
  for(const m of lengths){
   const b=button(m+t(' мин',' min'),()=>{data.minutes=m;save();draws();if(ready)summary();});
   b.dataset.minutes=String(m);lengthsEl.append(b);
  }
  draws();
  sidebar.append(labelled(t('Материал','Material'),booksEl),labelled(t('Язык занятия','Lesson language'),langEl),
   el('strong',heading),lengthsEl);
  const isBook=data.book!==cardsOnly;
  if(isBook){
   const goals=el('div','','tt-buttons');
   for(const g of targets){
    const b=button(g+'%',()=>{if(data.goal!==g){data.goal=g;save();void render();}});
    b.dataset.goal=String(g);b.setAttribute('aria-pressed',String(g===data.goal));goals.append(b);
   }
   sidebar.append(el('strong',t('Цель по лексике','Vocabulary target')),goals);
  }
  const rewards=el('div','','tt-rewards');
  const badges=[
   [data.sessions,t('Первый урок','First lesson'),'✦'],[data.exams,t('Сдана глава','Chapter passed'),'◆'],
   [data.perfect,t('Без ошибок','Perfect score'),'★']
  ] as const;
  for(const [count,name,sigil] of badges){
   const b=el('span',sigil+' '+name);
   b.toggleAttribute('data-earned',!!count);
   b.title=count?t('Получено','Earned'):t('Ещё не получено','Locked');
   rewards.append(b);
  }
  sidebar.append(el('strong',t('Награды кота','Cat’s rewards')),rewards,
   note(t('Завершено занятий · ','Lessons completed · ')+data.sessions));
  sidebar.append(button(t('Открыть читалку','Open reader'),()=>void go()));
  page.append(sidebar,main);renderPage(page,true);
  main.append(mentor(t('Собираю занятие…','Preparing a lesson…')));
  const book=choice();
  try{
   cards=readFlashcards();
   const c=book?await loadCourse(book,data.language,cards,data.goal,signal):
    isBook?await sampleCourse(data.language,cards,data.goal,signal):undefined;
   if(rev!==revision||!dlg.open)return;
   course=c;
   const memo=position();
   const next=c?.chapters.find(x=>!memo.passed.includes(x.id));
   chapter=c?.chapters.find(x=>x.id===memo.last)??next??c?.chapters[0];
   ready=true;
   summary();
  }catch{
   if(rev!==revision||!dlg.open)return;
   main.replaceChildren(mentor(t('Не получилось прочитать материал. Попробуй другую книгу или проверь хранилище.','Could not load this material. Try another book or check storage.')));
  }
  function summary(){
   const current=chapter,plan=durationPlan(data.minutes,!!current),memo=position();
   const read=!!current&&memo.read.includes(current.id);
   main.replaceChildren(el('h3',title()));
   if(course&&!current){
    main.append(mentor(t('Здесь пока нет слов. Для скана сначала распознай текст в читалке.','No words found. For scans, run OCR in the reader first.')));return;
   }
   if(course&&current){
    const score=el('div','','tt-score');
    score.append(el('b',percent(course.coverage)),el('span',t('знакомой лексики','known vocabulary')));
    const hint=course.needed===0?t('Цель достигнута!','Target reached!'):
     t('До цели нужно выучить слов · ','Words to target · ')+course.needed;
    const time=course.days?t('Примерно дней · ','Estimated days · ')+course.days:
     course.needed?t('Пока мало данных для прогноза','More study history needed'):'';
    const stats=panel(score,meter(course.known,course.total,t('Охват','Coverage')),el('b',hint));
    if(time)stats.append(el('span',time));
    if(course.days&&!course.last14)stats.append(note(t(
     'За последние две недели новых слов нет. Прогноз опирается на прежний темп.',
     'No new words in the last two weeks. The estimate uses your earlier pace.')));
    else if(course.days&&course.activeDays===1)stats.append(note(t(
     'Новые слова зафиксированы лишь в один день. Срок пока очень приблизительный.',
     'New words were recorded on just one day. This estimate may change substantially.')));
    const details=el('details');
    details.append(el('summary',t('Как считаем','How this works')),
     note(t('Считаем вхождения знакомых слов с повторами, без служебных слов. Срок предполагает, что ты учишь самые частые слова этой книги в темпе последних 28 дней, включая перерывы.',
       'Known word occurrences include repeats and exclude function words. This assumes you study the most frequent words in this book at the pace of the last 28 days, including breaks.')),
     note(t('Слов со вторым успешным ответом за 28 дней · ','Words reaching a second successful recall in 28 days · ')+course.recent+
      t('. Дней с такими словами · ','. Days with these words · ')+course.activeDays));
    if(course.recent)details.append(note(t('За последние 14 дней · ','Last 14 days · ')+course.last14+
     t('. За предыдущие 14 дней · ','. Previous 14 days · ')+(course.recent-course.last14)));
    if(course.undated)details.append(note(t('Без точной даты, исключено из темпа · ',
     'Words without reliable dates, excluded from this rate · ')+course.undated));
    stats.append(details);
    if(course.partial)stats.append(note(t('Оценка по доступной части книги.','Estimate based on the available part of the book.')));
    const select=el('select');select.id='tutor-chapter';
    for(const [i,c] of course.chapters.entries()){
     const done=memo.passed.includes(c.id),seen=memo.read.includes(c.id);
     select.add(new Option((done?'✓ ':seen?'• ':'')+(i+1)+'. '+c.title,c.id));
    }
    select.value=current.id;
    select.onchange=()=>{
     chapter=course!.chapters[select.selectedIndex];
     save(s=>{position(s).last=chapter!.id;});
     summary();main.querySelector('select')?.focus();
    };
    main.append(stats,labelled(t('Глава','Chapter')+' · '+course.chapters.filter(c=>memo.passed.includes(c.id)).length+
     ' / '+course.chapters.length+t(' сдано',' passed'),select));
   }
   pool=tasks(data.language,cards,current?.words??[],title());
   const set=batch(pool,data,plan.size,'practice'),errors=batch(pool,data,plan.size,'misses');
   if(!set.length){
    main.append(mentor(t('Для этого языка пока нет карточек. Выбери книгу или попробуй мой рассказ.','No cards for this language yet. Choose a book or try my story.')));return;
   }
   main.append(mentor((errors.length?t('Начнём с трудных слов. ','Let’s revisit tricky words. '):'')+
     (current?t('Чтение ≈ ','Reading ≈ ')+plan.reading+t(' мин. ',' min. '):'')+
     t('Заданий · ','Exercises · ')+set.length+t('. Время ориентировочное, спешить некуда.','. Times are estimates. Take your time.')));
   const actions=el('div','','tt-actions');
   actions.append(control('tutor-start',t('Начать занятие','Start lesson'),()=>run(set,'practice'),true));
   if(errors.length)actions.append(control('tutor-misses',t('Трудные слова','Tricky words')+' · '+errors.length,()=>run(errors,'misses')));
   if(current){
    actions.append(control('tutor-read',read?t('Перечитать','Read again'):t('Читать главу','Read chapter'),()=>readChapter(current)));
    if(read)actions.append(examButton());
    if(book&&chapterTools?.startDeck)actions.append(control('tutor-deck',t('В карточки','Create cards'),()=>void deck(current)));
   }
   main.append(actions);
   if(current&&!read)main.append(note(t('После чтения появится контрольная по главе.','The chapter test opens after reading.')));
  }
 }
 function examButton(){return control('tutor-exam',t('Контрольная','Chapter test'),()=>{
  const questions=batch(pool,data,durationPlan(data.minutes,true).test,'exam');
  if(questions.length)run(questions,'exam');
 });}
 async function deck(c:CourseChapter){
  const tools=chapterTools,rev=revision;
  if(!tools?.startDeck||!choice())return;
  try{
   const {openBookCards}=await import('./book-cards');
   if(!dlg.open||rev!==revision||chapter!==c)return;
   let generation:number|undefined;
   openBookCards({...cardSelection(c),title:title(),language:data.language,remote:!!tools.remote,preselectAll:true,
    current:()=>dlg.open&&rev===revision&&chapter===c,sources:()=>{
     generation=tools.generation();
     if(generation===undefined&&tools.indexing())return;
     return tools.sources().filter(d=>d.enabled);
    },lookup:(ids,word)=>tools.cardArticles(generation!,ids,word),
    start:name=>{dlg.close();launcher.close();tools.startDeck!(name);}
   });
  }catch{report(t('Не получилось подготовить карточки.','Could not prepare cards.'));}
 }
 async function go(docId?:string,offset?:number,quote?:string){
  try{
   if(await visit(docId,offset,quote)){dlg.close();launcher.close();return;}
  }catch{/* Leave the lesson open. */}
  report(t('Не удалось открыть текст. Проверь, что книга не изменилась.','Could not open the text. Check that the book hasn’t changed.'));
 }
 function readChapter(c:CourseChapter){
  cancel();
  const content=el('article','','tt-reading'),text=el('div',c.text,'tt-text');
  text.lang=data.language;text.tabIndex=0;
  content.append(el('h3',c.title),text);
  const row=el('div','','tt-actions');
  row.append(control('tutor-finish-reading',t('Глава прочитана','Finished reading'),()=>{
   save(s=>markChapter(position(s),c.id));
   renderPage(panel(el('h3',c.title),mentor(t('Проверим, что запомнилось? Для зачёта нужно 80% верных ответов.',
    'Ready for a test? Score 80% to pass.')),examButton()));
  },true));
  if(choice())row.append(button(t('В читалке со словарём','Read with dictionary'),()=>void go(c.docId,c.offset)));
  content.append(row);renderPage(content);text.focus();
 }
 function exampleButton(task:Task,extras:HTMLElement){
  const label=t('Примеры из книг','Book examples');
  let active:AbortController|undefined;
  const examples=control('tutor-examples',label,async()=>{
   if(active){active.abort();return;}
   const owner=work.signal,search=new AbortController();
   active=search;
   const stop=()=>search.abort();
   owner.addEventListener('abort',stop,{once:true});
   const info=note(t('Ищу в книгах…','Searching your books…'));
   info.setAttribute('role','status');
   const bar=meter(0,1,t('Поиск примеров','Example search'));
   extras.replaceChildren(info,bar);
   examples.textContent=t('Остановить поиск','Stop search');
   let rendered=0,skipped=0;
   try{
    await findExamples(task.item,data.language,sourceBook(task,data.book),search.signal,p=>{
     skipped=p.skipped;
     const part=p.section-1+p.fraction;
     bar.value=(p.book-1+part/p.sections)/p.books;
     info.textContent=t('Книга ','Book ')+p.book+' / '+p.books+
      (p.sections>1?t(' · раздел ',' · section ')+p.section+' / '+p.sections:'');
     for(const hit of p.hits.slice(rendered)){
      const quote=el('blockquote');
      quote.append(hit.before,el('mark',hit.match),hit.after,
       button(hit.title,()=>void go(hit.docId,hit.offset,hit.match)));
      extras.append(quote);
      rendered++;
     }
    });
    if(owner.aborted)return;
    const message=search.signal.aborted?t('Поиск остановлен.','Search stopped.'):
     rendered?t('Найдено примеров · ','Examples found · ')+rendered:
     t('В проверенных текстах других примеров нет.','No more examples in the texts checked.');
    info.textContent=message+(skipped?t(' Пропущено разделов без доступного текста · ',
     ' Sections with no readable text skipped · ')+skipped:'');
    if(!search.signal.aborted&&!skipped)examples.disabled=true;
   }catch{info.textContent=t('Не удалось проверить книги.','Could not check the books.');}
   finally{
    owner.removeEventListener('abort',stop);
    active=undefined;
    bar.remove();
    examples.textContent=examples.disabled?label:t('Повторить поиск','Search again');
   }
  });
  return examples;
 }
 function run(initial:Task[],kind:'practice'|'misses'|'exam'){
  const queue=initial.slice(),missed=new Set<Task>(),rated=new Set<string>(),attempts=new Map<string,number>();
  const exam=kind==='exam',total=queue.length,items=pool.map(x=>x.item);
  let index=0,correct=0;
  save(s=>{if(chapter)position(s).last=chapter.id;});
  function question(){
   const rev=cancel(),task=queue[index],item=task.item,tries=attempts.get(task.key)??0;
   const errors=new Map(data.misses).get(task.key)??0;
   const exercise=makeExercise(item,items,data.language,Math.max(tries,Math.ceil(errors/2)),exam,index);
   const area=el('section','','tt-exercise'),bar=el('div','','tt-top');
   const label=exam?t('Контрольная','Chapter test'):kind==='misses'?t('Трудные слова','Tricky words'):t('Занятие','Lesson');
   bar.append(el('strong',label),el('b',String(index+1)+' / '+queue.length));
   area.append(bar,meter(index,queue.length,label),note(task.source));
   const instructions={
    choice:t('Восстанови слово из текста','Choose the missing word'),
    cloze:t('Впиши слово как в тексте','Type the missing word as printed'),
    spelling:t('Собери слово из букв','Unscramble the letters'),
    reverse:t('Вспомни слово по обороту карточки','Recall the word from the back of the card')
   };
   const prompt=el('p',exercise.prompt,'tt-prompt');prompt.lang=data.language;prompt.id='tutor-prompt';
   const hint=el('p',exercise.hint,'tt-mask');
   area.append(el('h3',instructions[exercise.kind]),prompt,hint);
   const form=el('form','','tt-actions');form.id='tutor-choices';
   const input=el('input');input.id='tutor-input';input.type='text';input.lang=data.language;
   input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.maxLength=160;
   input.setAttribute('aria-label',instructions[exercise.kind]);input.placeholder=t('Твой ответ','Your answer');
   if(exercise.options.length){
    for(const word of exercise.options)form.append(button(word,()=>answer(word)));
   }else{
    const submit=control('tutor-submit',t('Проверить','Check'),()=>{},true);
    submit.type='submit';form.append(input,submit);
   }
   form.onsubmit=e=>{e.preventDefault();if(input.value.trim())answer(input.value);};
   form.append(control('tutor-skip',t('Не помню','I forgot'),()=>answer('')));
   area.append(form);
   const result=el('section','','tt-review');result.setAttribute('aria-live','polite');area.append(result);
   let answered=false;
   function answer(value:string){
    if(answered||!dlg.open||rev!==revision)return;
    answered=true;
    const ok=checkExercise(exercise,value);
    if(!ok){
     missed.add(task);
     if(!exam)replay(queue,task,index,tries+1);
    }else if(!tries)correct++;
    attempts.set(task.key,tries+1);
    save(s=>rememberResult(s,task.key,ok));
    form.remove();hint.remove();
    const feedback=el('div','','tt-feedback');
    feedback.dataset.result=ok?'right':'miss';
    feedback.append(el('strong',ok?t('Верно!','Correct!'):t('Ответ','Answer')),el('b',exercise.answer));
    if(!ok&&value)feedback.append(note(t('Твой вариант · ','Your answer · ')+value));
    if(item.example)feedback.append(el('p',item.example));
    if(item.back&&exercise.kind!=='reverse')feedback.append(el('p',item.back));
    const actions=el('div','','tt-actions'),extras=el('div','','tt-examples');
    const next=control('tutor-next',index+1===queue.length?t('Итоги','Results'):t('Дальше','Next'),()=>{
     if(rev!==revision)return;
     if(++index<queue.length)question();else finish();
    },true);
    actions.append(next);
    if(!exam&&task.hit&&ok&&!task.hit.known){
     const known=control('tutor-known',t('Отметить «Знаю»','Mark known'),()=>{
      try{
       const key='reader-known-v1:'+data.language,set=marks(key);
       set.add(item.key);readerStorage.setItem(key,JSON.stringify([...set]));
       known.disabled=true;known.textContent=t('Знаю ✓','Known ✓');dirty=true;
       window.dispatchEvent(new Event('reader-known-changed'));
      }catch{noSave();}
     });
     actions.append(known);
    }
    const card=task.card;
    if(!exam&&card&&!rated.has(card.id)&&(isDue(card)||!card.reviews)){
     const rate=control('tutor-rate',ok?t('Карточка · Хорошо','Card · Good'):t('Карточка · Снова','Card · Again'),()=>{
      try{
       writeFlashcard(reviewCard(card,ok?'good':'again'),card);
       rated.add(card.id);rate.disabled=true;dirty=true;
       rate.textContent=t('Оценка учтена','Rated');window.dispatchEvent(new Event('platinum-study-saved'));
      }catch{report(t('Карточка изменилась или недоступна. Оценка не сохранена.','Card unavailable or changed. Rating not saved.'));}
     });
     rate.title=t('Изменить срок следующего повторения карточки','Reschedule this card');actions.append(rate);
    }
    result.append(feedback,actions,extras);
    next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});
    if(books.length)actions.append(exampleButton(task,extras));
   }
   renderPage(area);
   (input.isConnected?input:form.querySelector('button'))?.focus({preventScroll:true});
  }
  function finish(){
   cancel();
   const passed=exam&&passExam(correct,total);
   const firstPass=passed&&chapter&&!position().passed.includes(chapter.id);
   const prize=correct===total&&!data.perfect?'★ '+t('Без ошибок','Perfect score'):
     firstPass&&!data.exams?'◆ '+t('Сдана глава','Chapter passed'):
     !data.sessions?'✦ '+t('Первый урок','First lesson'):'';
   const next=chapter&&course?.chapters[course.chapters.indexOf(chapter)+1];
   save(s=>{
    s.sessions++;
    if(correct===total)s.perfect++;
    if(passed&&chapter){
     if(firstPass)s.exams++;
     markChapter(position(s),chapter.id,true);
     if(next)position(s).last=next.id;
    }
   });
   const result=el('section','','tt-exercise');result.id='tutor-results';
   const headline=exam?passed?t('Глава сдана','Chapter passed'):t('Попробуй ещё раз','Try again'):
    t('Занятие завершено','Lesson complete');
   const line=t('С первого раза · ','First try · ')+correct+' / '+total;
   const response=prize?t('Дарю тебе награду «','You earned “')+prize+t('»!','”!'):
    missed.size?t('Я запомнил трудные слова. Давай потренируем их отдельно.','I saved the tricky words for another round.'):
    t('Всё верно. Отличная работа!','All correct. Well done!');
   result.append(el('h3',headline),el('strong',line),meter(correct,total,line),mentor(response));
   if(exam)result.append(note(t('Для зачёта требуется 80%.','Pass mark · 80%.')));
   const actions=el('div','','tt-actions');
   if(missed.size){
    const words=el('p',Array.from(missed,x=>x.item.word).join(' · '));
    result.append(words);
    actions.append(control('tutor-retry',t('Разобрать ошибки','Review mistakes'),()=>run([...missed],'misses')));
   }
   if(chapter){
    const current=chapter;
    if(!exam)actions.append(control('tutor-read',t('Читать главу','Read chapter'),()=>readChapter(current),true));
    if(!passed&&position().read.includes(current.id))actions.append(examButton());
    if(passed&&next)actions.append(control('tutor-next-chapter',t('Следующая глава','Next chapter'),()=>void render(),true));
    if(passed&&!next&&course?.chapters.every(c=>position().passed.includes(c.id)))
     result.append(el('b',t('Все главы пройдены!','All chapters completed!')));
   }
   actions.append(button(t('К плану','Lesson plan'),()=>void render()));
   result.append(actions);
   if(dirty)result.append(note(t('При возврате к плану прогресс обновится.','Return to the plan to refresh your progress.')));
   renderPage(result);actions.querySelector('button')?.focus({preventScroll:true});
  }
  question();
 }
 try{await start();}catch{if(dlg.open)fail();}
}
