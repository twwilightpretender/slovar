import {pairContext} from './pair-context';
import {readingLocation,reviewCard,schedule,type Direction,type Flashcard,type Rating} from '../core/flashcards';
import {isGrammar} from '../core/study';
import {answerParts,checkAnswer,clozeFor,grammarNote} from '../core/recall';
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
}
interface Actions {
 grade?:(rating:Rating)=>void;
 step?:(delta:number)=>void;
 next?:()=>void;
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
 if('speechSynthesis' in window&&window.speechSynthesis.speaking)window.speechSynthesis.cancel();
}
function speaker(text:string,code:string,notice:Actions['notice']){
 if(!('speechSynthesis' in window)||!['en','fr','de','ru','la','grc'].includes(code))return;
 const unavailable=()=>notice(say('Нет локального голоса для этого языка.','No local voice for this language.'));
 return button(say('▷ Слушать','▷ Listen'),()=>{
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
 const {grade,step,next,undo}=actions,reverse=options.direction==='reverse';
 const panel=el('section','','pd-practice');
 const pair=readingLocation(card.sourceId)?.pair;
 const grammar=isGrammar(card),gap=!pair&&(reverse||grammar)?clozeFor(card,uiEnglish()):null;
 if(pair){
  panel.classList.add('pd-practice-pair');
  const from=language.toUpperCase(),to=pair.other.language.toUpperCase();
  source=(reverse?to+' → '+from:from+' → '+to)+' · '+(reverse?pair.other.title:source);
 }
 const {meaning,example}=pair?{meaning:card.back,example:''}:answerParts(card.back);
 const question=reverse?meaning:card.front,answer=reverse?card.front:meaning;
 const face=button('',()=>flip(!revealed),'pd-flash-face');
 const byline=el('span','','pd-card-source-line'),img=el('img','','pd-cover');
 img.alt='';img.src=savedCardCover(card);byline.append(img,el('span',source));
 const word=el('strong','','pd-flash-word');
 word.dir='auto';
 const hint=el('span',gap?.hint,'pd-cloze-hint');
 const answerText=el('span',answer,'pd-flash-answer');
 answerText.dir='auto';
 const prompt=el('small');
 const solution=el('div','','pd-solution');
 const controls=el('div','','pd-response');
 const auxiliary=el('div','','pd-practice-tools');
 const typed=el('input');typed.type='text';typed.autocomplete='off';typed.spellcheck=false;typed.autocapitalize='off';typed.maxLength=1200;
 typed.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&!e.repeat){e.preventDefault();flip(true);}
 };
 const changeMode=button('',()=>{options.typed=!options.typed;flip(false);},'pd-typing');
 const reveal=button(say('Показать ответ','Show answer'),()=>flip(true),'pd-card-primary');
 typed.oninput=()=>{reveal.textContent=typed.value.trim()?say('Проверить','Check'):say('Показать ответ','Show answer');};
 let revealed=false;
 function flip(on:boolean){
  revealed=on;
  const cloze=reverse&&!options.article?null:gap;
  const clue=cloze?.prompt??question;
  word.textContent=clue;word.classList.toggle('pd-long',clue.length>50);
  typed.placeholder=cloze?say('Заполни пропуск','Fill the blank'):say('Твой ответ','Your answer');
  typed.setAttribute('aria-label',typed.placeholder);
  face.replaceChildren(byline,word);
  if(cloze?.hint&&cloze.hint!==source)face.append(hint);
  solution.replaceChildren();controls.replaceChildren();auxiliary.replaceChildren();
  prompt.textContent=on?grade?say('← Снова  ·  Свайп  ·  Помню →','← Again  ·  Swipe  ·  Got it →'):say('Без оценки','Ungraded'):
   say('Нажми, чтобы проверить себя','Tap to check your answer');
  if(on){
   face.append(answerText);
   const note=grammarNote(card,uiEnglish());
   solution.setAttribute('role','status');
   if(options.typed&&typed.value.trim()){
    const full=checkAnswer(typed.value,reverse?answer:card.back,question);
    const result=cloze&&full==='different'?checkAnswer(typed.value,cloze.answer,question):full;
    const feedback=el('p','','pd-check');
    feedback.dataset.result=result;
    feedback.append(el('strong',result==='correct'?say('Верно','Correct'):result==='close'?say('Почти','Almost'):say('Сравни с ответом','Compare your answer')),el('span',typed.value));
    solution.append(feedback);
   }
   if(pair)solution.append(pairContext(pair,card.sourceName,reverse));
   if(example&&example!==note)solution.append(el('p',example,'pd-card-example'));
   if(note)solution.append(el('p',note,'pd-grammar-note'));
   if(grade){
    const ratings=el('div','','pd-card-ratings'+(options.advanced?'':' pd-simple-ratings'));
    const labels:[Rating,string][]=options.advanced?
     [['again',tr('Снова')],['hard',tr('Трудно')],['good',tr('Хорошо')],['easy',tr('Легко')]]:
     [['again',tr('Не помню')],['good',tr('Помню')]];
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
   }else if(next)controls.append(button(say('Дальше · без оценки','Next · ungraded'),next,'pd-card-primary'));
  }else{
   changeMode.textContent=options.typed?say('Без ввода','Skip typing'):say('Ввести ответ','Type answer');
   auxiliary.append(changeMode);
   if(reverse&&gap){
    const article=button(options.article?say('Всё слово','Whole word'):say('Артикль','Article'),()=>{
     options.article=!options.article;typed.value='';flip(false);
    },'pd-article-practice');
    auxiliary.append(article);
   }
   reveal.textContent=options.typed&&typed.value.trim()?say('Проверить','Check'):say('Показать ответ','Show answer');
   if(options.typed)controls.append(typed);
   controls.append(reveal);
  }
  face.append(prompt);
  face.setAttribute('aria-label',[clue,cloze?.hint,on?answer:'',on?say('Скрыть ответ','Hide answer'):say('Показать ответ','Show answer')].filter(Boolean).join('. '));

  if(pair){
   const sides=[[card.front,language],[meaning,pair.other.language]];
   if(reverse)sides.reverse();
   for(const [text,code] of sides.slice(0,on?2:1)){
    const play=speaker(text,code,actions.notice);
    if(play){play.textContent+=' · '+code.toUpperCase();auxiliary.append(play);}
   }
  }else if(!reverse&&!cloze||on){
   const fill=card.front.includes('___');
   const speak=fill?(cloze?.prompt??card.front).split(' · ')[0].replaceAll('___',()=>cloze?.answer??meaning):grammar?meaning:card.front;
   const play=speaker(speak,language,actions.notice);
   if(play&&(on||!grammar&&!fill))auxiliary.append(play);
  }
  if(step){
   const arrow=(delta:number)=>{
    const b=button(delta<0?'‹':'›',()=>step(delta),'pd-step');
    b.setAttribute('aria-label',delta<0?say('Предыдущая карточка','Previous card'):say('Следующая карточка','Next card'));
    return b;
   };
   auxiliary.prepend(arrow(-1));auxiliary.append(arrow(1));
  }
  if(panel.isConnected)focus();
 }
 function focus(){(options.typed&&!revealed?typed:face).focus({preventScroll:true});}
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
 panel.append(face,solution,controls,auxiliary);flip(initiallyRevealed);
 return {panel,focus};
}
