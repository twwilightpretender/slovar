import {type Direction,type Flashcard,isNew} from './flashcards';
import {answerParts,checkAnswer,clozeFor,translationVariants} from './recall';
import {reversePrompt} from './practice-quote';
import {isGrammar} from './study';

export interface ExamQuestion {
 card:Flashcard;
 prompt:string;
 hint:string;
 answer:string;
 options:string[];
}

// An exam is a snapshot, separate from the graded queue and its undo history.
// The caller supplies the complete set for the selected direction.
export function examReady(cards:Flashcard[],direction:Direction){
 return cards.length>1&&cards.every(c=>!isNew(c,direction));
}
function shuffle<T>(values:T[],random:()=>number){
 const order=values.slice();
 for(let i=order.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));
  [order[i],order[j]]=[order[j],order[i]];
 }
 return order;
}
function question(card:Flashcard,direction:Direction):ExamQuestion{
 const reverse=direction==='reverse',meaning=answerParts(card.back).meaning;
 const gap=!reverse&&isGrammar(card)?clozeFor(card):null;
 const prompt=gap?.prompt??(reverse?reversePrompt(card,meaning):card.front);
 return {card,prompt,hint:gap?.hint??'',answer:gap?.answer??(reverse?card.front:meaning),options:[]};
}
// Avoid using alternate senses of the same word or overlapping translations
// as distractors. Keep all examples and explanations for the post-test review.
function optionsFor(q:ExamQuestion,pool:ExamQuestion[],random:()=>number){
 if(q.prompt.includes('___')||isGrammar(q.card))return [];
 const used=new Set<string>();
 const prompt=q.prompt.normalize('NFC').toLowerCase();
 for(const item of pool)if(item.prompt.normalize('NFC').toLowerCase()===prompt){
  for(const s of translationVariants(item.answer))used.add(s);
 }
 const options=[q.answer];
 for(const item of shuffle(pool,random)){
  const terms=translationVariants(item.answer);
  if(terms.some(s=>used.has(s))||item.prompt.includes('___')||isGrammar(item.card))continue;
  for(const s of terms)used.add(s);
  options.push(item.answer);
  if(options.length===4)break;
 }
 return options.length>1?shuffle(options,random):[];
}
export function examQuestions(cards:Flashcard[],direction:Direction,random:()=>number=Math.random,fullSet=cards){
 // Retrying even one missed word should still offer choices from the lesson.
 const pool=fullSet.map(c=>question(c,direction));
 const selected=cards===fullSet?pool:cards.map(c=>question(c,direction));
 return shuffle(selected,random).slice(0,10).map(q=>({...q,options:optionsFor(q,pool,random)}));
}
export function examAnswer(q:ExamQuestion,value:string){
 const result=checkAnswer(value,q.answer,q.prompt);
 // Both 'suis' and 'je suis' are valid for 'je ___ (être)'.
 if(result==='different'&&isGrammar(q.card))return checkAnswer(value,q.card.back,q.card.front);
 return result;
}
