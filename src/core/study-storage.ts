import {
 CARD_BYTES,CARD_KEY,CARD_LIMIT,PROGRESS_BYTES,STUDY_ARCHIVE_BYTES,progressKey,progressKeys,validMemory,validCard,decodeCards,encodeCards,
 compactBlock,decodeProgress,toProgress,validCardId,validProgress,type Flashcard,type Memory,type ProgressRow,
} from './flashcards';
import {restoreProgress} from './study';

const keys=[CARD_KEY,...progressKeys];
const watched=new Set([...keys,...keys.filter(k=>!compactBlock(k)).map(k=>'study-memory-v1:'+k)]);
const bucketOf=(id:string)=>progressKey(id)??CARD_KEY;
const memoryKey=(key:string)=>'study-memory-v1:'+key;
export const isStudyStorageKey=(key:string|null)=>key===null||watched.has(key);
type Reader=Pick<Storage,'getItem'>;
type Store=Reader&Pick<Storage,'setItem'|'removeItem'>;
type Update={key:string;before:string|null;after:string|null};

// The v1 card stays readable by an older tab. A fingerprint prevents FSRS
// history being attached to a different edit/review made by old code.
type SavedTrace=[id:string,created:number,reviews:number,memory:Memory];
function traces(key:string,raw:string|null){
 const result=new Map<string,SavedTrace>();
 if(raw===null)return result;
 if(raw.length>(key===CARD_KEY?CARD_BYTES:PROGRESS_BYTES))throw Error('Study history too large');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>(key===CARD_KEY?CARD_LIMIT:580))throw Error('Invalid memory store');
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==4||!validCardId(row[0])||bucketOf(row[0])!==key||
     !Number.isSafeInteger(row[1])||!Number.isSafeInteger(row[2])||result.has(row[0])||!validMemory(row[3]))throw Error('Invalid memory record');
  result.set(row[0],row as SavedTrace);
 }
 return result;
}
// New blocks have no legacy readers. Keep the two FSRS traces in the same
// atomic write as the schedule. Store the fixed catalogue coordinates once,
// and daily statistics as triples of UTC calendar day, successes and misses.
function pack(c:Flashcard){
 const [id,created,due,interval,reviews,stats]=toProgress(c);
 const position=Number(id.slice(20,23))*100+Number(id.slice(-2));
 return [position,created,due,interval,reviews,stats.remembered,stats.forgotten,stats.last,
  stats.days.flatMap(([day,a,b])=>[Date.parse(day+'T00:00:00Z')/86400000,a,b]),c.memory??null];
}
function unpack(key:string,raw:string|null):Flashcard[]{
 if(raw===null)return [];
 if(raw.length>PROGRESS_BYTES)throw Error('Study block too large');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>480)throw Error('Invalid study block');
 const seen=new Set<number>();
 return rows.map(r=>{
  if(!Array.isArray(r)||r.length!==10)throw Error('Invalid study record');
  const [pos,created,due,interval,reviews,remembered,forgotten,last,days,memory]=r;
  // Five digits encode language, lesson and position. progressKey below
  // validates the exact slot and the block it belongs to for that language.
  if(!Number.isSafeInteger(pos)||pos<10000||pos>99999||seen.has(pos)||!Array.isArray(days)||days.length>63||days.length%3)
   throw Error('Invalid study coordinates');
  seen.add(pos);
  const id='f1a5ca4d-0100-5000-8'+Math.floor(pos/100)+'-'+String(pos%100).padStart(12,'0');
  const history:NonNullable<Flashcard['stats']>['days']=[];
  for(let i=0;i<days.length;i+=3){
   if(!Number.isSafeInteger(days[i])||days[i]<-719528||days[i]>2932896)throw Error('Invalid review date');
   history.push([new Date(days[i]*86400000).toISOString().slice(0,10),days[i+1],days[i+2]]);
  }
  const row:ProgressRow=[id,created,due,interval,reviews,{remembered,forgotten,last,days:history}];
  if(progressKey(id)!==key||!validProgress(row))throw Error('Invalid study record');
  const card=restoreProgress(row);
  if(memory!==null){
   if(!validMemory(memory)||!validCard({...card,memory}))throw Error('Invalid study memory');
   card.memory=memory;
  }
  return card;
 });
}
function readBucket(store:Reader,key:string){
 if(compactBlock(key)){
  const base=store.getItem(key);
  return {key,base,extra:null,cards:unpack(key,base)};
 }
 const secondary=memoryKey(key);
 const base=store.getItem(key),extra=store.getItem(secondary);
 const history=traces(key,extra);
 const cards=key===CARD_KEY?decodeCards(base):decodeProgress(key,base).map(restoreProgress);
 for(const c of cards){
  if(bucketOf(c.id)!==key)throw Error('Invalid card location');
  const row=history.get(c.id);
  if(row&&row[1]===c.createdAt&&row[2]===c.reviews&&validCard({...c,memory:row[3]}))c.memory=row[3];
 }
 return {key,base,extra,cards};
}
// The desktop app can be interrupted between the FSRS sidecar and the card
// list, or between course blocks. An unfinished import must never become an
// automatic backup or the starting point for edits in the current window.
const importJournal='platinum-study-import-pending-v1';
function requireReady(store:Store){
 if(import.meta.env?.MODE==='desktop'&&store.getItem(importJournal)!==null)throw Error('Pending study import');
}
export function readStudy(store:Store){
 requireReady(store);
 return keys.flatMap(k=>readBucket(store,k).cards);
}
export function legacyCard(card:Flashcard){
 const {memory,...legacy}=card;
 return legacy;
}
function changes({key,base,extra,cards}:ReturnType<typeof readBucket>):Update[]{
 if(compactBlock(key)){
  const after=cards.length?JSON.stringify(cards.map(pack)):null;
  if(cards.length>480||after&&after.length>PROGRESS_BYTES)throw Error('Study block too large');
  return base===after?[]:[{key,before:base,after}];
 }
 const rows:SavedTrace[]=[];
 for(const c of cards)if(c.memory)rows.push([c.id,c.createdAt,c.reviews,c.memory]);
 const after=key===CARD_KEY?encodeCards(cards.map(legacyCard)):JSON.stringify(cards.map(toProgress));
 const memory=rows.length?JSON.stringify(rows):null;
 if(key!==CARD_KEY&&(cards.length>580||new TextEncoder().encode(after).length>PROGRESS_BYTES)||
    memory&&memory.length>(key===CARD_KEY?CARD_BYTES:PROGRESS_BYTES))throw Error('Flashcard storage limit');
 // Write the companion first. If the tab is killed between writes an unmatched
 // companion is harmless, and the previous v1 data is still authoritative.
 return [{key:memoryKey(key),before:extra,after:memory},{key,before:base,after}].filter(u=>u.before!==u.after);
}
export const archiveLimit=STUDY_ARCHIVE_BYTES;
const archive=(cards:Flashcard[])=>JSON.stringify({format:'platinum-study',version:1,createdAt:Date.now(),cards});
const bytes=(text:string)=>new TextEncoder().encode(text).length;
// A merged collection must still fit in a single backup, including the
// expanded course records and both FSRS directions. Reuse unchanged blocks
// between reviews. Check the projected data again after the import preview.
type Measure={base:string;extra:string|null;size:number};
const measured=new WeakMap<Store,Map<string,Measure>>();
function checkCapacity(store:Store,updates:Update[]){
 if(import.meta.env?.MODE!=='desktop'||!updates.length)return;
 const pending=new Map(updates.map(u=>[u.key,u]));
 const staged={getItem:(k:string)=>pending.has(k)?pending.get(k)!.after:store.getItem(k)};
 let cache=measured.get(store);
 if(!cache)measured.set(store,cache=new Map());
 let total=bytes(archive([]));
 for(const key of keys){
  const base=staged.getItem(key);
  if(!base){cache.delete(key);continue;}
  const extra=compactBlock(key)?null:staged.getItem(memoryKey(key));
  let entry=cache.get(key);
  if(entry?.base!==base||entry.extra!==extra){
   const {cards}=readBucket(staged,key);
   // Strip the brackets and include one separator per nonempty bucket.
   const size=cards.length?bytes(JSON.stringify(cards))-1:0;
   cache.set(key,entry={base,extra,size});
  }
  total+=entry.size;
  if(total-1>archiveLimit)throw Error('Archive too large');
 }
}
export function recoverStudyImport(store:Store){
 const raw=store.getItem(importJournal);
 if(raw===null)return;
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length<2||rows.length>watched.size)throw Error('Invalid import journal');
 const previous=new Map<string,string|null>();
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==2||!watched.has(row[0])||previous.has(row[0])||
    row[1]!==null&&typeof row[1]!=='string')throw Error('Invalid import journal');
  previous.set(row[0],row[1]);
 }
 // Validate every original bucket before changing any of them. A second
 // interruption during rollback simply repeats the outstanding writes.
 const original={getItem:(key:string)=>previous.has(key)?previous.get(key)!:store.getItem(key)};
 for(const key of keys)if(previous.has(key)||previous.has(memoryKey(key)))readBucket(original,key);
 for(const [key,value] of [...previous].reverse()){
  if(store.getItem(key)===value)continue;
  if(value===null)store.removeItem(key);else store.setItem(key,value);
 }
 store.removeItem(importJournal);
}
function commit(store:Store,updates:Update[],importing=false){
 requireReady(store);
 checkCapacity(store,updates);
 const journal=import.meta.env?.MODE==='desktop'&&importing&&updates.length>1;
 if(journal)store.setItem(importJournal,JSON.stringify(updates.map(({key,before})=>[key,before])));
 const written:Update[]=[];
 const put=(key:string,value:string|null)=>value===null?store.removeItem(key):store.setItem(key,value);
 try{
  for(const u of updates){
   if(store.getItem(u.key)!==u.before)throw new StudyConflict();
   put(u.key,u.after);written.push(u);
  }
  if(journal)store.removeItem(importJournal);
 }catch(error){
  // Quota errors are synchronous. Undo successful writes in reverse order,
  // without trampling an intervening edit by another tab.
  for(const u of written.reverse())if(store.getItem(u.key)===u.after)put(u.key,u.before);
  if(journal)store.removeItem(importJournal);
  throw error;
 }
 if(import.meta.env?.MODE==='desktop'&&written.length&&typeof window!=='undefined'&&store===window.localStorage)
   window.dispatchEvent(new Event('platinum-study-saved'));
}
export class StudyConflict extends Error {}
export function ensureSameCard(existing:Flashcard|undefined,expected:Flashcard|null|undefined){
 if(expected===undefined)return;
 if(!expected||!existing){
  if(existing||expected)throw new StudyConflict();
  return;
 }
 // Order of optional properties in old JSON isn't part of the revision.
 const stable=(c:Flashcard)=>JSON.stringify(progressKey(c.id)?[toProgress(c),c.memory]:
   [c.id,c.sourceId,c.sourceName,c.heading,c.entryId,c.front,c.back,c.deck,c.createdAt,c.due,c.interval,c.reviews,c.stats,c.memory]);
 if(stable(existing)!==stable(expected))throw new StudyConflict();
}
export function updateStudy(store:Store,id:string,card:Flashcard|null,expected?:Flashcard|null){
 if(!validCardId(id)||card&&(!validCard(card)||id!==card.id))throw Error('Invalid study update');
 const bucket=readBucket(store,bucketOf(id));
 ensureSameCard(bucket.cards.find(c=>c.id===id),expected);
 bucket.cards=bucket.cards.filter(c=>c.id!==id);
 if(card)bucket.cards.push(card);
 commit(store,changes(bucket));
}

export function exportStudy(store:Store){
 const raw=archive(readStudy(store));
 if(bytes(raw)>archiveLimit)throw Error('Archive too large');
 return raw;
}
// Only add missing IDs. Never replace local progress or accept arbitrary keys.
// Validate the whole import including the encoded per-bucket limits before
// offering the user a confirmation. Recheck all touched values on confirmation.
export function planStudyImport(store:Store,raw:string){
 requireReady(store);
 if(raw.length>archiveLimit||new TextEncoder().encode(raw).length>archiveLimit)throw Error('Archive too large');
 const archive=JSON.parse(raw);
 if(archive?.format!=='platinum-study'||archive.version!==1||!Array.isArray(archive.cards)||
    archive.cards.length>CARD_LIMIT+580*progressKeys.length)throw Error('Invalid study archive');
 const seen=new Set<string>(),buckets=new Map(keys.map(k=>[k,readBucket(store,k)]));
 const local=new Set([...buckets.values()].flatMap(b=>b.cards.map(c=>c.id)));
 let added=0;
 const changed=new Set<string>(),consulted=new Set<string>();
 for(const c of archive.cards){
  if(!validCard(c)||seen.has(c.id))throw Error('Invalid or duplicate card');
  seen.add(c.id);
  const key=bucketOf(c.id);
  consulted.add(key);
  if(key!==CARD_KEY){
   const canonical=restoreProgress(toProgress(c));
   if(c.front!==canonical.front||c.back!==canonical.back||c.sourceId!==canonical.sourceId||
    !c.stats||c.stats.days.length>21||c.stats.remembered+c.stats.forgotten!==c.reviews||!c.reviews)
     throw Error('Invalid lesson');
  }
  if(local.has(c.id))continue;
  buckets.get(key)!.cards.push(c);changed.add(key);added++;
 }
 const writes=[...changed].flatMap(k=>changes(buckets.get(k)!));
 checkCapacity(store,writes);
 // Duplicate decisions and FSRS companions may depend on rows the merge
 // does not rewrite. Recheck those, too, before committing any changes.
 const snapshot=[...consulted].map(key=>{
  const {base,extra}=buckets.get(key)!;
  return {key,base,extra};
 });
 return {added,skipped:seen.size-added,apply(){
  for(const {key,base,extra} of snapshot){
   if(store.getItem(key)!==base||!compactBlock(key)&&store.getItem(memoryKey(key))!==extra)
    throw new StudyConflict();
  }
  commit(store,writes,true);
 }};
}
