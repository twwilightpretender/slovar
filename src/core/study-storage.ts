import {
 CARD_BYTES,CARD_KEY,CARD_LIMIT,progressKey,progressKeys,validMemory,validCard,decodeCards,encodeCards,
 decodeProgress,toProgress,validCardId,type Flashcard,type Memory,
} from './flashcards';
import {restoreProgress} from './study';

const keys=[CARD_KEY,...progressKeys];
const bucketOf=(id:string)=>progressKey(id)??CARD_KEY;
const memoryKey=(key:string)=>'study-memory-v1:'+key;
export const isStudyStorageKey=(key:string|null)=>key===null||keys.includes(key)||keys.some(k=>memoryKey(k)===key);
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type Update={key:string;before:string|null;after:string|null};

// The v1 card stays readable by an older tab. A fingerprint prevents FSRS
// history being attached to a different edit/review made by old code.
type SavedTrace=[id:string,created:number,reviews:number,memory:Memory];
function traces(key:string,raw:string|null){
 const result=new Map<string,SavedTrace>();
 if(raw===null)return result;
 if(raw.length>CARD_BYTES)throw Error('Study history too large');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>(key===CARD_KEY?CARD_LIMIT:580))throw Error('Invalid memory store');
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==4||!validCardId(row[0])||bucketOf(row[0])!==key||
     !Number.isSafeInteger(row[1])||!Number.isSafeInteger(row[2])||result.has(row[0])||!validMemory(row[3]))throw Error('Invalid memory record');
  result.set(row[0],row as SavedTrace);
 }
 return result;
}
function readBucket(store:Store,key:string){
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
export function readStudy(store:Store){return keys.flatMap(k=>readBucket(store,k).cards);}
export function legacyCard(card:Flashcard){
 const {memory,...legacy}=card;
 return legacy;
}
function changes({key,base,extra,cards}:ReturnType<typeof readBucket>):Update[]{
 const rows:SavedTrace[]=[];
 for(const c of cards)if(c.memory)rows.push([c.id,c.createdAt,c.reviews,c.memory]);
 const after=key===CARD_KEY?encodeCards(cards.map(legacyCard)):JSON.stringify(cards.map(toProgress));
 const memory=rows.length?JSON.stringify(rows):null;
 if(cards.length>(key===CARD_KEY?CARD_LIMIT:580)||new TextEncoder().encode(after).length>CARD_BYTES||
    memory&&memory.length>CARD_BYTES)throw Error('Flashcard storage limit');
 // Write the companion first. If the tab is killed between writes an unmatched
 // companion is harmless, and the previous v1 data is still authoritative.
 return [{key:memoryKey(key),before:extra,after:memory},{key,before:base,after}].filter(u=>u.before!==u.after);
}
function commit(store:Store,updates:Update[]){
 const written:Update[]=[];
 const put=(key:string,value:string|null)=>value===null?store.removeItem(key):store.setItem(key,value);
 try{
  for(const u of updates){
   if(store.getItem(u.key)!==u.before)throw new StudyConflict();
   put(u.key,u.after);written.push(u);
  }
 }catch(error){
  // Quota errors are synchronous. Undo successful writes in reverse order,
  // without trampling an intervening edit by another tab.
  for(const u of written.reverse())if(store.getItem(u.key)===u.after)put(u.key,u.before);
  throw error;
 }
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

export const archiveLimit=8*1024*1024;
export function exportStudy(store:Store){
 return JSON.stringify({format:'platinum-study',version:1,createdAt:Date.now(),cards:readStudy(store)});
}
// Only add missing IDs. Never replace local progress or accept arbitrary keys.
// Validate the whole import including the encoded per-bucket limits before
// offering the user a confirmation. Recheck all touched values on confirmation.
export function planStudyImport(store:Store,raw:string){
 if(raw.length>archiveLimit||new TextEncoder().encode(raw).length>archiveLimit)throw Error('Archive too large');
 const archive=JSON.parse(raw);
 if(archive?.format!=='platinum-study'||archive.version!==1||!Array.isArray(archive.cards)||
    archive.cards.length>CARD_LIMIT+580*progressKeys.length)throw Error('Invalid study archive');
 const seen=new Set<string>(),buckets=new Map(keys.map(k=>[k,readBucket(store,k)]));
 const local=new Set([...buckets.values()].flatMap(b=>b.cards.map(c=>c.id)));
 let added=0;
 const changed=new Set<string>();
 for(const c of archive.cards){
  if(!validCard(c)||seen.has(c.id))throw Error('Invalid or duplicate card');
  seen.add(c.id);
  const key=bucketOf(c.id);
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
 return {added,skipped:seen.size-added,apply:()=>commit(store,writes)};
}
