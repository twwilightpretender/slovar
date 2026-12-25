import {readingLocation,type Flashcard} from './flashcards';
import {coverageSpelling,tokenizeCoverage} from './coverage';
import {studyKey} from './reading-picks';
import {quoteGap} from './practice-quote';
import {answerParts,clozeFor,translationVariants} from './recall';

export interface TutorWord {word:string;key:string;example:string;back?:string;docId?:string}
export interface Exercise {
 kind:'choice'|'cloze'|'spelling'|'reverse';
 prompt:string;answer:string;options:string[];hint:string;
}

const clean=(s:string)=>s.normalize('NFC').replace(/[\u00ad\u200b]/gu,'').trim().replace(/\s+/gu,' ');
const fold=(s:string)=>coverageSpelling(clean(s));
const articles:Record<string,RegExp>={
 en:/^(?:to|the|a|an) /u,fr:/^(?:un|une|le|la|les) /u,de:/^(?:der|die|das|ein|eine) /u,
};

// The dictionary headword can be "write" while the original quote contains
// "wrote". Grade the printed form. Use the family only to find other examples.
export function cardWord(card:Flashcard,lang:string):TutorWord{
 const gap=quoteGap(card);
 const fill=card.front.includes('___');
 const grammar=fill&&!gap?clozeFor(card):null;
 const meaning=clean(answerParts(card.back).meaning);
 const word=clean(gap?.answer??grammar?.answer??(fill?meaning:card.front));
 const head=fold(word),key=studyKey(Object.hasOwn(articles,lang)?head.replace(articles[lang],''):head,lang);
 const stem=grammar?.prompt??card.front;
 const fillable=fill&&word.length<=256&&(stem.match(/___/gu)?.length??0)<=8;
 const example=gap?.original??(fillable?clean(stem.replaceAll('___',()=>word)):'');
 const back=fill||fold(meaning)===fold(example)?'':meaning;
 const docId=readingLocation(card.sourceId)?.documentId;
 return docId?{word,key,example,back,docId}:{word,key,example,back};
}

// Never accept a related form or a missing accent as the exact word in the passage.
export function checkExercise(exercise:Exercise,input:string){
 const typed=fold(input);
 return typed!==''&&typed===fold(exercise.answer);
}

function containsFamily(text:string,key:string,lang:string){
 if(!key)return false;
 for(const match of tokenizeCoverage(text)){
  if(studyKey(match[0],lang)===key)return true;
 }
 return false;
}

// Mark every occurrence, but do not cut letters out of longer words.
// Reject an ambiguous context if another form of the same word would give it away.
function passage(example:string,answer:string,key:string,lang:string){
 const text=clean(example);
 if(!text||!answer||text.includes('___'))return '';
 const escaped=answer.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')
  .replace(/[’‘ʼ']/gu,"[’‘ʼ']").replace(/[‐‑-]/gu,'[‐‑-]');
 const exact=new RegExp('(?<![\\p{L}\\p{N}\\p{M}])'+escaped+'(?![\\p{L}\\p{N}\\p{M}])','giu');
 const prompt=text.replace(exact,'___');
 return prompt!==text&&/[\p{L}\p{N}]/u.test(prompt)&&!containsFamily(prompt,key,lang)?prompt:'';
}

function shuffled<T>(a:T[]){
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}

const glyphs=(s:string)=>s.match(/\P{M}\p{M}*|\p{M}+/gu)??[];
const isLetter=(s:string)=>/[\p{L}\p{N}]/u.test(s);
function scaffold(answer:string,shown:number){
 let remaining=Math.min(shown,glyphs(answer).filter(isLetter).length-1);
 return glyphs(answer).map(c=>isLetter(c)&&remaining--<=0?'•':c).join('');
}
function scramble(answer:string){
 const letters=glyphs(answer).filter(isLetter);
 const mixed=shuffled(letters.slice());
 if(mixed.join('')===letters.join('')){
  const other=mixed.findIndex(c=>c!==mixed[0]);
  if(other>0)[mixed[0],mixed[other]]=[mixed[other],mixed[0]];
 }
 return mixed.join(' · ');
}

// A distractor must come from the learner's own pool. Exclude duplicate
// glosses, synonyms recorded on a card, inflections and words still in view.
function choices(item:TutorWord,pool:readonly TutorWord[],lang:string,prompt:string){
 const seen=new Set([item.key,studyKey(item.word,lang)]);
 const used=new Set(item.back?translationVariants(item.back):[]);
 const values=[item.word],start=Math.floor(Math.random()*pool.length);
 const visible=new Set(Array.from(tokenizeCoverage(prompt),m=>studyKey(m[0],lang)));
 const phrase=/\s/u.test(item.word);
 for(let i=0;i<Math.min(96,pool.length)&&values.length<4;i++){
  const other=pool[(start+i)%pool.length];
  const word=clean(other.word);
  if(!word||!isLetter(word)||word.length>80||phrase!==/\s/u.test(word)||word.includes('___'))continue;
  const key=studyKey(word,lang);
  if(seen.has(other.key)||seen.has(key)||visible.has(key)||visible.has(other.key))continue;
  const glosses=other.back?translationVariants(other.back):[];
  if(glosses.some(v=>used.has(v)))continue;
  for(const g of glosses)used.add(g);
  seen.add(other.key);seen.add(key);values.push(word);
 }
 return values.length>=2?shuffled(values):[];
}

export function makeExercise(item:TutorWord,pool:readonly TutorWord[],lang:string,misses=0,exam=false,turn=0):Exercise{
 const answer=clean(item.word),gap=passage(item.example,answer,item.key,lang);
 const gloss=clean(item.back??'');
 const meaning=gloss&&!fold(gloss).includes(fold(answer))&&!containsFamily(gloss,item.key,lang)?gloss:'';
 const errors=exam?0:Math.max(0,misses);
 const size=glyphs(answer).filter(isLetter).length;
 const hint=scaffold(answer,exam?0:errors>1?Math.ceil(size/2):errors?2:1);
 // Retry a missed gap with choices; after repeated misses rebuild the
 // spelling. A test never inherits hints or weaker tasks from prior failures.
 if(gap&&errors<2){
  if(errors||turn%3===0){
   const options=choices({...item,word:answer},pool,lang,gap);
   if(options.length)return {kind:'choice',prompt:gap,answer,options,hint};
  }
  if(!errors&&(!meaning||turn%3!==2))return {kind:'cloze',prompt:gap,answer,options:[],hint};
 }
 if(meaning&&!errors)return {kind:'reverse',prompt:meaning,answer,options:[],hint};
 return {kind:'spelling',prompt:scramble(answer),answer,options:[],hint};
}
