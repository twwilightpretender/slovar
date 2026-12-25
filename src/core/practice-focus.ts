import {localDay,schedule,validCardId,type Direction,type Flashcard} from './flashcards';
import {sessionFor,canReverse} from './study';
import type {Checkpoint} from './study-resume';
import {quoteGap} from './practice-quote';

export type FocusKind='quotes'|'errors';
export type FocusRound=Checkpoint&{focus:FocusKind;started:number;early:number};
export const focusKey=(kind:FocusKind,side:Direction)=>'study-focus-v1:'+kind+':'+side;
export const focusSize=5;

// For a card studied in both directions, lifetime stats combine the two.
// Prefer the direction-specific trace, and use aggregate totals only if
// all reviews were in the requested direction (also covers old v1 cards).
function weakness(c:Flashcard,s:ReturnType<typeof schedule>){
 if(!s.reviews)return 0;
 const misses=Math.max(s.lapses,s.reviews===c.reviews?c.stats?.forgotten??0:0);
 const last=s.last==='again'?3:s.last==='hard'?2:0;
 if(!last&&(misses<2||misses*4<s.reviews))return 0;
 return last+Math.min(.8,misses/(s.reviews+2))+Math.min(.1,s.difficulty/100);
}

// Retain only the five best rows, with due items ahead of early practice.
// Do not cache a duplicate set of card texts or the extracted quotations.
export function focusPlan(items:Iterable<Flashcard>,kind:FocusKind,side:Direction,now:number,skip?:Set<string>){
 const top:{card:Flashcard;priority:number;due:number}[]=[];
 let count=0;
 for(const card of items){
  if(skip?.has(card.id)||side==='reverse'&&(!canReverse(card)||kind==='quotes'))continue;
  const state=schedule(card,side);
  const score=kind==='errors'?weakness(card,state):quoteGap(card)?1:0;
  if(!score)continue;
  count++;
  const priority=(state.due>now?0:state.reviews?10:5)+score;
  const index=top.findIndex(row=>priority>row.priority||priority===row.priority&&state.due<row.due);
  if(index<0&&top.length===focusSize)continue;
  top.splice(index<0?top.length:index,0,{card,priority,due:state.due});
  if(top.length>focusSize)top.pop();
 }
 return {count,batch:top.map(item=>item.card)};
}

export function startFocus(rows:Flashcard[],focus:FocusKind,direction:Direction,started:number,deck=''):FocusRound{
 return {round:sessionFor(rows),focus,direction,index:0,deck,started,early:0};
}

function stamp(card:Flashcard,side:Direction){
 const state=schedule(card,side);
 return [card.id,state.reviews,state.due] as const;
}

export function saveFocus(data:FocusRound,cards:Map<string,Flashcard>){
 const {round,direction,index,started,focus,early}=data;
 const ids=new Set([...round.queue,...round.missed]);
 return JSON.stringify({round,direction,index,started,focus,early,scoped:!!data.deck,
  stamps:[...ids].map(id=>stamp(cards.get(id)!,direction))});
}

// Restore references only. Reconstruct a selected deck from its first card.
// A grade in another tab, reset, deletion, or different day invalidates the
// remaining questions. Unfinished normal lessons use their original key.
export function readFocus(raw:string|null,cards:Map<string,Flashcard>,kind:FocusKind,side:Direction,now:number):FocusRound|undefined{
 if(!raw||raw.length>4096||kind==='quotes'&&side!=='forward')return;
 try{
  const {round,direction,index,started,focus,early,scoped,stamps}=JSON.parse(raw);
  if(focus!==kind||direction!==side||typeof scoped!=='boolean'||!Number.isSafeInteger(started)||
     started<0||started>now||localDay(started)!==localDay(now))return;
  const {queue,missed,total,answered,hard=0,replay}=round;
  const ids=(a:unknown):a is string[]=>Array.isArray(a)&&a.every(validCardId)&&new Set(a).size===a.length;
  if(!ids(queue)||!ids(missed)||!queue.length||typeof replay!=='boolean'||
    ![total,index,answered,early,hard].every(n=>Number.isInteger(n)&&n>=0)||
    total>focusSize||index>=queue.length||answered>total||early>answered||hard+missed.length>answered)return;
  if(replay?answered!==total||!queue.every(id=>missed.includes(id)):
    answered+queue.length!==total||queue.some(id=>missed.includes(id)))return;
  const deck=scoped?cards.get(queue[0])?.deck:'';
  if(scoped&&!deck)return;
  const current=[];
  for(const id of new Set([...queue,...missed])){
   const card=cards.get(id);
   if(!card||deck&&deck!==card.deck||side==='reverse'&&!canReverse(card)||
      focus==='quotes'&&!quoteGap(card)||focus==='errors'&&!weakness(card,schedule(card,side)))return;
   current.push(stamp(card,side));
  }
  if(JSON.stringify(current)!==JSON.stringify(stamps))return;
  return {round:{queue,missed,total,answered,hard,replay},direction,deck,index,started,focus,early};
 }catch{return;}
}
