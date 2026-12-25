// The renderer reads the current, already open profile. Only the small opt-in
// records cross IPC. Complete books and the original PDF bytes stay local.
import {collect,preview} from '../../sync/profile.mjs';
import {planStudyImport,isStudyStorageKey,readStudy} from '../core/study-storage';
import {readerStorage,finishSyncedReader} from '../ui/reader-storage';
import {libraryKey} from '../ui/reader-files';
import {createResearchArchive} from '../ui/reader-archive';
import {decodeArchive} from '../ui/reader-archive-format';
import {allNotes,putNote,deleteNote} from '../ui/reader-research-store';
import {withBookOperationLock} from '../ui/reader-book-journal';

export async function call(action,data={}){
  const reply=await window.platinumBeta.call(action,data);
  if(reply.error)throw Error('beta');
  return reply.value;
}
const stringify=JSON.stringify;
const watch=()=>new Map(Object.keys(localStorage).filter(isStudyStorageKey).map(k=>[k,localStorage.getItem(k)]));
const jsonEqual=(a,b)=>stringify(a)===stringify(b);
function noteValue({revision,...n}){return n;}
export async function capture(flush,consent){
  const reader=consent.reading||consent.notes;
  if(reader&&!await flush(true))throw Error('busy');
  const before=watch();
  const study={format:'platinum-study',version:1,createdAt:Date.now(),cards:consent.cards?readStudy(localStorage):[]};
  const library=readerStorage.getItem(libraryKey);
  const archive=reader?await createResearchArchive():null;
  const titles=new Map();
  const entries=[...(await collect(study,archive,consent,titles))];
  return {study,library,archive,entries,consent,before,flush,titles};
}
function studyWrites(before,result){
  // Use the ordinary study importer against an empty in-memory store to
  // validate every card, both memory traces, quotas and built-in course IDs.
  const after=new Map();
  const staged={getItem:k=>after.get(k)??null,setItem:(k,v)=>after.set(k,v),removeItem:k=>after.delete(k)};
  planStudyImport(staged,stringify(result)).apply();
  const changes=[];
  for(const name of new Set([...before.keys(),...after.keys()])){
    if(!isStudyStorageKey(name))throw Error('invalid');
    const old=before.get(name)??null,next=after.get(name)??null;
    if(old!==next)changes.push([localStorage,name,old,next]);
  }
  return changes;
}
export async function plan(original,remote){
  const {archive,study,consent,before,library}=original;
  const records=new Map(remote.records);
  const snapshot={...remote,records};
  const mutations=[],notes=[],diff=[];
  let unmatched=[],projected;
  if(remote.pending||remote.conflicts.length||remote.offline)throw Error('busy');
  if(archive){
    const old=(await decodeArchive(archive)).manifest;
    projected=await preview(study,archive,snapshot,consent);
    unmatched=projected.unmatched;
    const updated=(await decodeArchive(projected.reader)).manifest;
    const from=new Map(old.storage);
    for(const [name,value] of updated.storage){
      const initial=from.get(name)??null;
      if(initial===value)continue;
      if(!/^reader-(?:view-v1|known-v1|book-position-v1|bookmarks-v1|shelf-v1)(?::|$)/.test(name))throw Error('invalid');
      mutations.push([readerStorage,name,initial,value]);
    }
    if(old.library.active!==updated.library.active)mutations.push([readerStorage,libraryKey,library,stringify(updated.library)]);
    const oldNotes=new Map(old.notes.map(n=>[n.id,n]));
    for(const item of updated.notes){
      const previous=oldNotes.get(item.id);
      if(previous&&jsonEqual(noteValue(previous),noteValue(item)))continue;
      if(previous&&previous.documentId!==item.documentId)throw Error('duplicate');
      notes.push([previous,item]);
    }
  }else{
    const cards=new Map(study.cards.map(c=>[c.id,c]));
    for(const [id,value] of records)if(id.startsWith('card/')&&value){
      if('card/'+value.id!==id)throw Error('invalid');cards.set(value.id,value);
    }
    projected={study:{...study,cards:[...cards.values()]}};
  }
  if(consent.cards)mutations.push(...studyWrites(before,projected.study));
  const local=new Map(original.entries);
  for(const [name,value] of records){
    const group=name.startsWith('card/')?'cards':name.startsWith('note/')?'notes':'reading';
    if(consent[group]&&!unmatched.includes(name)&&!jsonEqual(local.get(name),value))
      diff.push({name,value,previous:local.get(name)});
  }
  async function apply(){
    // Re-check all input snapshots. A stale plan never writes over a new grade.
    const entries=[...(await collect(projected.study,projected.reader,consent))];
    if(!await original.flush(!!archive))throw Error('busy');
    const committed=[],changedNotes=[];
    await withBookOperationLock(async()=>{
      if(consent.cards&&!jsonEqual([...watch()].sort(),[...before].sort()))throw Error('busy');
      if(archive&&readerStorage.getItem(libraryKey)!==library)throw Error('busy');
      if(notes.length){
        const current=new Map((await allNotes()).map(n=>[n.id,n]));
        for(const [old,item] of notes)if(!jsonEqual(current.get(item.id),old))throw Error('busy');
      }
      try{
        for(const row of mutations){
          const [store,k,prev,next]=row;
          if(store.getItem(k)!==prev)throw Error('busy');
          if(next===null)store.removeItem(k);else store.setItem(k,next);
          committed.push(row);
        }
        for(const [prev,item] of notes){
          await putNote(item,prev?(prev.revision??0):undefined);
          changedNotes.push([prev,{...item,revision:(prev?.revision??0)+1}]);
        }
        await call('applied',{entries,cursor:remote.cursor});
        if(mutations.some(([store])=>store===readerStorage))finishSyncedReader();
      }catch(error){
        for(const [store,k,prev,next] of committed.reverse()){
          if(store.getItem(k)===next){if(prev===null)store.removeItem(k);else store.setItem(k,prev);}
        }
        for(const [prev,item] of changedNotes.reverse()){
          if(prev)await putNote(prev,item.revision);else await deleteNote(item);
        }
        throw error;
      }
    });
    location.reload();
  }
  return {diff,unmatched,apply};
}
