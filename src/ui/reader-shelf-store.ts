import {readerStorage} from './reader-storage';
import {clockKey,readingTimer,shelfKey,validReadingTime,validPosition,type ReadingTime,type ShelfPosition} from './reader-shelf-model';
import type {ReaderDocument} from './reader-files';

export const shelfId=(d:ReaderDocument)=>d.book?.id??d.id;
export function getPosition(id:string){
  const raw=readerStorage.getItem(shelfKey+id);
  if(raw===null)return;
  const item:unknown=JSON.parse(raw);
  if(!validPosition(item))throw Error('Unreadable shelf position');
  return item;
}

export function changePosition(id:string,patch:Partial<ShelfPosition>){
  const next={progress:0,updated:0,finished:false,...getPosition(id),...patch};
  if(!validPosition(next))throw Error('Invalid shelf position');
  readerStorage.setItem(shelfKey+id,JSON.stringify(next));
}

// Only store per-day totals and opaque document identifiers. A damaged or
// newer record must not be overwritten. Retries merge uncommitted deltas.
export function readActivity():ReadingTime[]{
  const value:unknown=JSON.parse(readerStorage.getItem(clockKey)??'[]');
  if(!validReadingTime(value))throw Error('Unreadable reading activity');
  return value;
}
export function attachShelfStore(panel:HTMLElement,bookInView:()=>ReaderDocument|undefined){
  const pending=new Map<string,ReadingTime>();
  let failed=false;
  const credit=readingTimer((day,id,amount)=>{
    const row=pending.get(day+id)??[day,id,0];
    row[2]+=amount;
    pending.set(day+id,row);
  });
  function flush(){
    if(!pending.size)return;
    try{
      const history=readActivity();
      const indexed=new Map(history.map(row=>[row[0]+row[1],row]));
      for(const [key,[day,id,ms]] of pending){
        const prior=indexed.get(key);
        if(prior)prior[2]+=ms;
        else history.push([day,id,ms]);
      }
      if(!validReadingTime(history))throw Error('Reading activity capacity reached');
      readerStorage.setItem(clockKey,JSON.stringify(history));
      pending.clear();
    }catch{failed=true;}
  }
  function tick(interaction=false){
    const doc=document.visibilityState==='visible'&&document.hasFocus()&&!panel.hidden&&
      !panel.hasAttribute('data-reader-settings-open')&&!document.querySelector('dialog[open],body.drawer,.reader-notes:not([hidden])')&&
      panel.getClientRects().length?bookInView():undefined;
    credit(doc?shelfId(doc):'',performance.now(),Date.now(),interaction);
  }
  function pause(){
    credit('',performance.now(),Date.now(),false);
    flush();
  }
  let ticks=0;
  window.setInterval(()=>{tick();if(++ticks%15===0)flush();},1000);
  for(const name of ['pointerdown','wheel','keydown'])panel.addEventListener(name,()=>{
    tick(true);
  },{capture:true,passive:true});
  window.addEventListener('blur',pause);
  window.addEventListener('pagehide',pause);
  window.addEventListener('focus',()=>tick(true));
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden')pause();else tick(true);
  });
  return {
    flush, tick, pause, failed:()=>failed,
    remember(doc:ReaderDocument,fraction:number){
      try{
        const id=shelfId(doc),n=doc.book?.number??1,total=doc.book?.total??1;
        const progress=(n-1+Math.min(1,Math.max(0,fraction)))/total;
        // Don't perturb a consistent archive snapshot on non-reading actions.
        if(progress!==getPosition(id)?.progress)changePosition(id,{progress,updated:Date.now()});
      }catch{failed=true;}
    },
    changed(id:string){
      try{
        if(getPosition(id))changePosition(id,{edition:undefined,finished:false,progress:0});
      }catch{failed=true;}
    },
    assign(id:string,edition:string){
      try{changePosition(id,{edition,updated:Date.now()});}catch{failed=true;}
    },
    visited(doc:ReaderDocument){
      try{changePosition(shelfId(doc),{updated:Date.now()});}catch{failed=true;}
    }
  };
}
