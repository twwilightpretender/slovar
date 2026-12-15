import {type Direction,type Flashcard} from '../core/flashcards';
import {examAnswer,examQuestions,type ExamQuestion} from '../core/exam';
import {grammarNote,answerParts} from '../core/recall';
import {uiEnglish} from './locale';
import {say} from './study-shelf';
import {button,el,meter} from './study-elements';
import './study-exam.css';

type Response={question:ExamQuestion;value:string;result:ReturnType<typeof examAnswer>};

// Exam attempts are local to this dialog. There are deliberately no writes to
// the review store, day limit, saved lesson, or achievements.
export function openExam(cards:Flashcard[],title:string,direction:Direction){
 if(!cards.length||document.getElementById('pd-exam'))return;
 const view=el('dialog');view.id='pd-exam';
 const heading=el('h2',say('Мини-экзамен','Mini exam'));heading.id='pd-exam-title';
 view.setAttribute('aria-labelledby',heading.id);
 const close=button('×',()=>view.close());close.setAttribute('aria-label',say('Закрыть','Close'));
 const head=el('header');head.append(heading,close);
 const body=el('section'),name=el('p',title,'pd-exam-topic');
 view.append(head,name,body);
 view.addEventListener('close',()=>view.remove(),{once:true});
 document.body.append(view);view.showModal();
 const reset=()=>{body.replaceChildren();view.scrollTop=0;};
 function start(items:Flashcard[],retry=false){
  const questions=examQuestions(items,direction,Math.random,cards);
  const responses:Response[]=[];
  function render(){
   reset();
   const q=questions[responses.length];
   if(!q){finish();return;}
   const ordinal=responses.length+1;
   const progress=el('div','','pd-exam-meter');
   const label=retry?say('Работа над ошибками','Retry mistakes'):say('Вопрос','Question');
   progress.append(el('span',label+' '+ordinal+' / '+questions.length),meter(ordinal,questions.length,label));
   const prompt=el('h3',q.prompt);prompt.dir='auto';prompt.tabIndex=-1;
   body.append(progress,prompt);
   if(q.hint&&q.hint!==title)body.append(el('p',q.hint,'pd-exam-hint'));
   const actions=el('div','','pd-exam-options');
   body.append(actions);
   let answered=false;
   const submit=(value:string)=>{
    if(answered||!view.open)return;
    answered=true;
    responses.push({question:q,value,result:examAnswer(q,value)});
    render();
   };
   if(q.options.length){
    for(const text of q.options){
     const choice=button(text,()=>submit(text));choice.dir='auto';actions.append(choice);
    }
    prompt.focus({preventScroll:true});
   }else{
    const form=el('form'),input=el('input');
    input.type='text';input.autocomplete='off';input.autocapitalize='off';input.spellcheck=false;input.maxLength=1200;
    input.placeholder=say('Твой ответ','Your answer');input.setAttribute('aria-label',input.placeholder);
    const accept=el('button',say('Ответить','Submit'));accept.type='submit';accept.disabled=true;
    input.oninput=()=>{accept.disabled=!input.value.trim();};
    input.onkeydown=e=>{if(e.key==='Enter'&&(e.repeat||e.isComposing))e.preventDefault();};
    form.onsubmit=e=>{e.preventDefault();if(!accept.disabled)submit(input.value.trim());};
    form.append(input,accept);actions.append(form);
    input.focus({preventScroll:true});
   }
   const skip=button(say('Не знаю','Skip'),()=>submit(''),'pd-exam-skip');
   body.append(skip,el('small',say('Ответы будут в конце. Расписание повторений сохранится.','Answers appear at the end. Your review schedule stays the same.')));
  }
  function finish(){
   const misses=responses.filter(r=>r.result!=='correct');
   const score=el('h3',(misses.length?say('Верно','Correct'):say('Всё верно','Perfect'))+' · '+(responses.length-misses.length)+' / '+responses.length,'pd-exam-score');
   score.tabIndex=-1;score.setAttribute('role','status');
   const actions=el('div','','pd-exam-actions');
   if(misses.length)actions.append(button(say('Повторить ошибки','Retry mistakes'),()=>start(misses.map(r=>r.question.card),true),'pd-exam-retry'));
   actions.append(button(say('Ещё раз','New attempt'),()=>start(cards)),button(say('К набору','Back to set'),()=>view.close()));
   body.append(score,actions);
   const more=el('details');more.append(el('summary',say('Верные ответы','Correct answers')));
   for(const {question:q,value,result} of responses){
    const row=el('article');
    row.dataset.result=result;
    row.append(el('strong',q.prompt));
    if(result!=='correct'){
     const marker=result==='close'?say('Почти','Almost'):say('Твой ответ','Your answer');
     row.append(el('p',marker+' · '+(value||say('Пропуск','Skipped')),'pd-exam-mistake'));
    }
    row.append(el('p',q.answer,'pd-exam-right'));
    const note=grammarNote(q.card,uiEnglish())||answerParts(q.card.back).example;
    if(note)row.append(el('small',note));
    (result==='correct'?more:body).append(row);
   }
   if(misses.length<responses.length)body.append(more);
   score.focus({preventScroll:true});
  }
  render();
 }
 start(cards);
}
