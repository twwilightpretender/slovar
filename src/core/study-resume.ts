import {localDay,schedule,validCardId,type Direction,type Flashcard} from './flashcards';
import {canReverse,lessonCards,lessons,type Session} from './study';

export interface Checkpoint {
 round:Session;
 lessonCode?:string;
 deck?:string;
 direction:Direction;
 index:number;
}

// Store only session references. Rebuild draft questions from the fixed slots
// and use current saved progress to reject a stale queue after another tab grades.
export function encodeCheckpoint(data:Checkpoint,now:number){
 return JSON.stringify({...data,at:now,day:localDay(now)});
}

function distinctIds(value:unknown):value is string[]{
 return Array.isArray(value)&&value.every(validCardId)&&new Set(value).size===value.length;
}
function validRound(s:Session){
 if(!s||!distinctIds(s.queue)||!distinctIds(s.missed)||typeof s.replay!=='boolean')return false;
 const {total,answered,queue,missed,hard=0}=s;
 if(!Number.isInteger(hard)||hard<0||hard>answered-missed.length)return false;
 if(!Number.isInteger(total)||total<1||total>100||!Number.isInteger(answered)||answered>total
    ||answered<missed.length||!queue.length)return false;
 return s.replay?answered===total&&queue.every(id=>missed.includes(id)):
  answered+queue.length===total&&queue.every(id=>!missed.includes(id));
}
export function decodeCheckpoint(raw:string|null,cards:Flashcard[],now:number):Checkpoint|undefined{
 if(!raw||raw.length>16384)return;
 let parsed;
 try{parsed=JSON.parse(raw);}catch{return;}
 if(!parsed||!Number.isSafeInteger(parsed.at)||parsed.at>now||parsed.day!==localDay(now)
    ||localDay(parsed.at)!==parsed.day)return;
 const {direction,round,index,lessonCode,deck}=parsed as Checkpoint;
 if(direction!=='forward'&&direction!=='reverse'||!validRound(round)
    ||!Number.isInteger(index)||index<0||index>=round.queue.length
    ||deck!==undefined&&(typeof deck!=='string'||deck.length>80))return;
 const lesson=lessons.find(l=>l.code===lessonCode);
 if(lessonCode!==undefined&&!lesson)return;
 const saved=new Map(cards.map(c=>[c.id,c]));
 const drafts=new Map(lesson?lessonCards(lesson,parsed.at).map(c=>[c.id,c]):[]);
 for(const id of [...round.queue,...round.missed]){
  const c=saved.get(id)??drafts.get(id);
  if(!c||direction==='reverse'&&!canReverse(c)||(lesson?!drafts.has(id):deck&&deck!==c.deck))return;
  const progress=schedule(c,direction);
  if(round.missed.includes(id)){
   if(progress.last!=='again'||progress.due-progress.interval*60_000>parsed.at)return;
  }else if(progress.due>parsed.at)return;
 }
 return {round,index,direction,...(deck!==undefined?{deck}:{}),...(lesson?{lessonCode}:{})};
}
