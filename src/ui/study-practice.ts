import {checkQuote,reversePrompt,type QuoteGap} from '../core/practice-quote';
import {listeningControls,playCard,stopCardVoice,type Listening} from './study-listening';
import {pairContext} from './pair-context';
import {readingLocation,reviewCard,schedule,type Direction,type Flashcard,type Rating} from '../core/flashcards';
import {isGrammar} from '../core/study';
import {answerParts,checkAnswer,checkDictation,clozeFor,grammarNote} from '../core/recall';
import {savePlatinumPreference} from '../private/profile-storage';
import {tr,uiEnglish} from './locale';
import {say} from './study-shelf';
import {button,el,intervalLabel} from './study-elements';
import {savedCardCover} from './platinum-covers';

export interface PracticeOptions {
 direction:Direction;
 advanced:boolean;
 typed:boolean;
 article:boolean;
 motion:boolean;
 listening?:Listening;
}
interface Actions {
 gap?:QuoteGap;
 self?:(again:boolean)=>void;
 grade?:(rating:Rating)=>void;
 step?:(delta:number)=>void;
 next?:()=>void;
 listen?:()=>void;
 undo?:()=>void;
 notice:(text:string)=>void;
}

// Native vertical scrolling takes precedence. A cancelled gesture or a drag
// from the question side can never submit an assessment.
function swipe(face:HTMLButtonElement,motion:boolean,grade:Actions['grade'],revealed:()=>boolean){
 let drag:{id:number;x:number;y:number}|undefined;
 let moved=false;
 function reset(){
  drag=undefined;
  face.style.transform='';
  delete face.dataset.swipe;
 }
 const qualifies=(x:number,y:number)=>Math.abs(x)>Math.abs(y)*1.6&&Math.abs(x)>Math.min(96,face.clientWidth*.22);
 face.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0){reset();return;}
  moved=false;
  if(!grade||!revealed())return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  face.setPointerCapture(e.pointerId);
 };
 face.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  if(Math.abs(x)>12)moved=true;
  if(!moved)return;
  face.dataset.swipe=qualifies(x,y)?(x>0?'good':'again'):'';
  if(motion)face.style.transform='translateX('+Math.max(-25,Math.min(25,x*.2))+'px) rotate('+Math.max(-3,Math.min(3,x*.02))+'deg)';
 };
 face.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  const x=e.clientX-drag.x,y=e.clientY-drag.y;
  reset();
  if(qualifies(x,y)){moved=true;grade?.(x>0?'good':'again');}
 };
 face.onpointercancel=face.onlostpointercapture=reset;
 face.addEventListener('click',e=>{if(moved&&e.detail)e.stopImmediatePropagation();},true);
}

// Never pass personal text to cloud voices. No language fallback for Latin
// or Greek where the available voice may represent a different language.
export function stopSpeech(){
 stopCardVoice();
 if('speechSynthesis' in window&&window.speechSynthesis.speaking)window.speechSynthesis.cancel();
}
function speaker(text:string,code:string,notice:Actions['notice']){
 const unavailable=()=>notice(say('Нет локального голоса для этого языка.','No local voice for this language.'));
 if(import.meta.env?.MODE==='desktop'&&window.platinumDesktop?.speak)return button(say('Слушать','Listen'),async()=>{
  const result=await playCard(text,code,0);
  if(result!=='ok'&&result!=='stopped')unavailable();
 },'pd-listen');
 if(!('speechSynthesis' in window)||!['en','fr','de','ru','la','grc'].includes(code))return;
 return button(say('Слушать','Listen'),()=>{
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().split(/[-_]/)[0]===code);
  if(!voice){unavailable();return;}
  stopSpeech();
  const phrase=new SpeechSynthesisUtterance(text);
  phrase.voice=voice;phrase.lang=voice.lang;phrase.rate=.9;
  phrase.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))unavailable();};
  speechSynthesis.speak(phrase);
 },'pd-listen');
}

export function practiceCard(card:Flashcard,source:string,language:string,options:PracticeOptions,actions:Actions,initiallyRevealed:boolean){
 const {grade,step,next,undo,gap:quote,self}=actions,reverse=options.direction==='reverse';
 const panel=el('section','','pd-practice');
 const pair=readingLocation(card.sourceId)?.pair;
 const grammar=isGrammar(card),gap=!pair&&(reverse||grammar)?clozeFor(card,uiEnglish()):null;
 if(pair){
  panel.classList.add('pd-practice-pair');
  const from=language.toUpperCase(),to=pair.other.language.toUpperCase();
  source=(reverse?to+' → '+from:from+' → '+to)+' · '+(reverse?pair.other.title:source);
 }
 const {meaning,example}=pair?{meaning:card.back,example:''}:answerParts(card.back);
 const question=reverse?reversePrompt(card,meaning):card.front,answer=reverse?card.front:meaning;
 if(quote)panel.classList.add('pd-quote-gap');
 const listening=!quote&&!reverse&&options.listening?.enabled?options.listening:undefined;
 const fill=card.front.includes('___');
 const spoken=fill?(gap?.prompt??card.front).split(' · ')[0].replaceAll('___',()=>gap?.answer??meaning):grammar?meaning:card.front;
 const listen=listening?listeningControls(listening,spoken,language,!grammar&&!fill,()=>{
  typed.value='';flip(false);
 }):undefined;
 const writing=()=>options.typed||!!listen||!!quote;
 const face=button('',()=>flip(!revealed),'pd-flash-face');
 const byline=el('span','','pd-card-source-line'),img=el('img','','pd-cover');
 img.alt='';img.src=savedCardCover(card);byline.append(img,el('span',source));
 const word=el('strong','','pd-flash-word');
 word.dir='auto';
 const hint=el('span',gap?.hint,'pd-cloze-hint');
 const answerText=el('span',quote?.answer??answer,'pd-flash-answer');
 answerText.dir='auto';
 const prompt=el('small');
 const solution=el('div','','pd-solution');
 const controls=el('div','','pd-response');
 const auxiliary=el('div','','pd-practice-tools');
 const typed=el('input');typed.type='text';typed.autocomplete='off';typed.spellcheck=false;typed.autocapitalize='off';typed.maxLength=listen?2000:1200;
 if(listen)panel.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!e.repeat)void listen.play();}
 };
 typed.onkeydown=e=>{
  if(listen&&(e.ctrlKey||e.metaKey))return;
  if(e.key==='Enter'&&!e.isComposing&&!e.repeat){e.preventDefault();flip(true);}
 };
 const changeMode=button('',()=>{options.typed=!options.typed;flip(false);},'pd-typing');
 const reveal=button(say('Показать ответ','Show answer'),()=>flip(true),'pd-card-primary');
 typed.oninput=()=>{reveal.textContent=typed.value.trim()?say('Проверить','Check'):say('Показать ответ','Show answer');};
 let revealed=false;
 function flip(on:boolean){
  revealed=on;
  const cloze=reverse&&!options.article?null:gap;
  const clue=quote?.prompt??cloze?.prompt??question;
  word.textContent=clue;word.classList.toggle('pd-long',clue.length>50);
  typed.placeholder=quote?say('Как в цитате','As in the text'):cloze?say('Заполни пропуск','Fill the blank'):say('Твой ответ','Your answer');
  if(listen){
   listen.task.disabled=on||grammar||fill;
   typed.placeholder=listen.translate()?say('Введи значение','Type the meaning'):say('Напиши, что слышишь','Type what you hear');
  }
  typed.setAttribute('aria-label',typed.placeholder);
  if((quote||reverse&&question!==meaning)&&!on)face.replaceChildren(word);
  else if(listen&&!on)face.replaceChildren(listen.wave,el('span',typed.placeholder,'pd-hearing-title'));
  else{
   face.replaceChildren(byline,word);
   if(cloze?.hint&&cloze.hint!==source)face.append(hint);
   if(listen&&spoken!==clue&&spoken!==answer)face.append(el('span',spoken,'pd-flash-spoken'));
  }
  solution.replaceChildren();controls.replaceChildren();auxiliary.replaceChildren();
  const left=tr(options.advanced?'Снова':'Не помню'),right=tr(options.advanced?'Хорошо':'Помню');
  prompt.textContent=on?grade?'← '+left+say('  ·  Свайп  ·  ','  ·  Swipe  ·  ')+right+' →':say('Без оценки','Ungraded'):
   say('Нажми, чтобы проверить себя','Tap to check your answer');
  if(on){
   face.append(answerText);
   const note=grammarNote(card,uiEnglish());
   solution.setAttribute('role','status');
   if(writing()&&typed.value.trim()){
    const full=quote?checkQuote(typed.value,quote.answer):listen&&!listen.translate()?checkDictation(typed.value,spoken):checkAnswer(typed.value,reverse?answer:card.back,question);
    const result=!quote&&!listen&&cloze&&full==='different'?checkAnswer(typed.value,cloze.answer,question):full;
    const feedback=el('p','','pd-check');
    feedback.dataset.result=result;
    feedback.append(el('strong',result==='correct'?say('Верно','Correct'):result==='close'?say('Почти','Almost'):say('Сравни с ответом','Compare your answer')),el('span',typed.value));
    solution.append(feedback);
   }
   if(quote){
    if(!fill&&meaning!==quote.original)solution.append(el('p',card.front+' · '+meaning,'pd-grammar-note'));
    if(!pair)solution.append(el('p',quote.original,'pd-card-example'));
   }
   if(pair)solution.append(pairContext(pair,card.sourceName,reverse));
   if(reverse&&!quote&&question!==meaning)solution.append(el('p',meaning,'pd-card-example'));
   if(!quote&&example&&example!==note)solution.append(el('p',example,'pd-card-example'));
   if(note)solution.append(el('p',note,'pd-grammar-note'));
   if(grade){
    const ratings=el('div','','pd-card-ratings'+(options.advanced?'':' pd-simple-ratings'));
    const labels:[Rating,string][]=options.advanced?
     [['again',left],['hard',tr('Трудно')],['good',right],['easy',tr('Легко')]]:
     [['again',left],['good',right]];
    const now=Date.now();
    for(const [rating,title] of labels){
     const key=String(ratings.childElementCount+1);
     const projected=schedule(reviewCard(card,rating,now,options.direction),options.direction);
     const b=button(title,()=>grade(rating));b.dataset.rating=rating;b.setAttribute('aria-keyshortcuts',key);
     const shortcut=el('kbd',key);shortcut.setAttribute('aria-hidden','true');
     b.append(el('small',intervalLabel(projected.interval)),shortcut);
     ratings.append(b);
    }
    controls.append(ratings);
    auxiliary.append(button(options.advanced?tr('Простые оценки'):tr('Расширенные оценки'),()=>{
     options.advanced=!options.advanced;savePlatinumPreference('pd-rating',options.advanced?'1':'0');flip(true);
    },'pd-rating-mode'));
   }else if(self){
    const repeat=button(say('Ещё раз','Try again'),()=>self(true));
    const ok=button(say('Вспомнил','Got it'),()=>self(false));
    repeat.dataset.self='repeat';ok.dataset.self='remembered';
    controls.append(repeat,ok);
   }else if(next)controls.append(button(say('Дальше · без оценки','Next · ungraded'),next,'pd-card-primary'));
  }else{
   changeMode.textContent=options.typed?say('Без ввода','Skip typing'):say('Ввести ответ','Type answer');
   if(!quote&&!listen)auxiliary.append(changeMode);
   if(reverse&&gap){
    const article=button(options.article?say('Всё слово','Whole word'):say('Артикль','Article'),()=>{
     options.article=!options.article;typed.value='';flip(false);
    },'pd-article-practice');
    auxiliary.append(article);
   }
   reveal.textContent=writing()&&typed.value.trim()?say('Проверить','Check'):say('Показать ответ','Show answer');
   if(writing())controls.append(typed);
   controls.append(reveal);
  }
  face.append(prompt);
  if(listen&&!on)face.setAttribute('aria-label',typed.placeholder+'. '+say('Показать ответ','Show answer'));
  else face.setAttribute('aria-label',[clue,cloze?.hint,on?answer:'',on?say('Скрыть ответ','Hide answer'):say('Показать ответ','Show answer')].filter(Boolean).join('. '));

  if(actions.listen&&(!on||listen)){
   auxiliary.append(button(listen?say('С текстом','With text'):say('На слух','By ear'),actions.listen,'pd-hearing-toggle'));
  }
  if(!listen&&(!quote||on)&&pair){
   const sides=[[card.front,language],[meaning,pair.other.language]];
   if(reverse)sides.reverse();
   for(const [text,code] of sides.slice(0,on?2:1)){
    const play=speaker(text,code,actions.notice);
    if(play){play.textContent+=' · '+code.toUpperCase();auxiliary.append(play);}
   }
  }else if(!listen&&(!quote||on)&&(!reverse&&!cloze||on)){
   const play=speaker(quote?.original??spoken,language,actions.notice);
   if(play&&(on||!grammar&&!fill))auxiliary.append(play);
  }
  if(step){
   const arrow=(delta:number)=>{
    const b=button(delta<0?'‹':'›',()=>step(delta),'pd-step');
    b.setAttribute('aria-label',delta<0?say('Предыдущая карточка','Previous card'):say('Следующая карточка','Next card'));
    return b;
   };
   const secondary=el('div','','pd-practice-actions');
   secondary.append(...auxiliary.childNodes);
   auxiliary.replaceChildren(arrow(-1),secondary,arrow(1));
  }
  if(panel.isConnected)focus();
 }
 function focus(){(writing()&&!revealed?typed:face).focus({preventScroll:true});}
 face.onkeydown=e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
  const delta=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
  const rating=/^[1-4]$/.test(e.key)?controls.querySelectorAll<HTMLButtonElement>('[data-rating]')[Number(e.key)-1]:undefined;
  if(!delta&&!rating&&e.key!=='Backspace'&&!(next&&revealed&&e.key==='Enter'))return;
  e.preventDefault();e.stopPropagation();
  if(e.repeat)return;
  if(delta)step?.(delta);
  else if(rating)rating.click();
  else if(e.key==='Backspace')undo?.();
  else next?.();
 };
 swipe(face,options.motion,grade,()=>revealed);
 panel.append(face);
 if(listen){panel.classList.add('pd-by-ear');panel.append(listen.bar);}
 panel.append(solution,controls,auxiliary);flip(initiallyRevealed);
 return {panel,focus};
}
