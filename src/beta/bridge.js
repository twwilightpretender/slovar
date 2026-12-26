// The renderer reads the current, already open profile. Only the small opt-in
// records cross IPC. Complete books and the original PDF bytes stay local.
import {group} from '../../sync/groups.mjs';
import {extrasSnapshot,sharedEntries,projectExtras,countsKey} from '../../sync/extras.mjs';
import {collect,preview} from '../../sync/profile.mjs';
import {planStudyImport,isStudyStorageKey,readStudy} from '../core/study-storage';
import {readerStorage,finishSyncedReader} from '../ui/reader-storage';
import {libraryKey} from '../ui/reader-files';
import {createResearchArchive} from '../ui/reader-archive';
import {decodeArchive} from '../ui/reader-archive-format';
import {stageSync} from '../core/sync-journal';
import {allNotes,exchangeNotes,forgetNoteReceipt} from '../ui/reader-research-store';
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
  const reader=consent.reading||consent.notes||consent.tutor;
  const device=(await call('status')).id;
  if(reader&&!await flush(true))throw Error('busy');
  const before=watch();
  const study={format:'platinum-study',version:1,createdAt:Date.now(),cards:consent.cards?readStudy(localStorage):[]};
  const library=readerStorage.getItem(libraryKey);
  const archive=reader?await createResearchArchive():null;
  const titles=new Map(),refs=new Map();
  const entries=[...(await collect(study,archive,consent,titles,refs))];
  const extras=extrasSnapshot(readerStorage,consent);
  const shared=sharedEntries(extras,refs,device);
  if(consent.tutor&&!extras.get(countsKey)){
    const baseline=stringify(shared.get('tutor/awards')??{base:[0,0,0]});
    readerStorage.setItem(countsKey,baseline);extras.set(countsKey,baseline);
  }
  entries.push(...shared);
  return {study,library,archive,entries,consent,before,flush,titles,refs,extras,device};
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
  const records=new Map(remote.records.filter(([k])=>consent[group(k)]));
  const snapshot={...remote,records};
  const mutations=[],notes=[],diff=[];
  let unmatched=[],projected;
  if(remote.pending||remote.conflicts.length||remote.offline)throw Error('busy');
  if(archive&&(consent.reading||consent.notes)){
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
    for(const [id,value] of records)if(consent.cards&&id.startsWith('card/')&&value){
      if('card/'+value.id!==id)throw Error('invalid');cards.set(value.id,value);
    }
    projected={study:{...study,cards:[...cards.values()]}};
  }
  if(consent.cards)mutations.push(...studyWrites(before,projected.study));
  const shared=projectExtras(original.extras,original.refs,records,unmatched);
  for(const [key,value] of shared){
    const was=original.extras.get(key);
    if(was!==value)mutations.push([readerStorage,key,was,value]);
  }
  const local=new Map(original.entries);
  for(const [name,value] of records){
    if(consent[group(name)]&&!unmatched.includes(name)&&!jsonEqual(local.get(name),value))
      diff.push({name,value,previous:local.get(name)});
  }
  async function apply(guard=()=>true){
    // DOM button handlers may pass a click event instead of a guard.
    if(typeof guard!=='function')guard=()=>true;
    // Re-check all input snapshots. A stale plan never writes over a new grade.
    const entries=[...(await collect(projected.study,projected.reader,consent)),
      ...sharedEntries(shared,original.refs,original.device)];
    if(!await original.flush(!!archive))throw Error('busy');

    await withBookOperationLock(async()=>{
      if(!guard()||!jsonEqual([...extrasSnapshot(readerStorage,consent)],[...original.extras]))throw Error('busy');
      if(consent.cards&&!jsonEqual([...watch()].sort(),[...before].sort()))throw Error('busy');
      if(archive&&readerStorage.getItem(libraryKey)!==library)throw Error('busy');
      if(notes.length){
        const current=new Map((await allNotes()).map(n=>[n.id,n]));
        for(const [old,item] of notes)if(!jsonEqual(current.get(item.id),old))throw Error('busy');
      }
      if(!guard())throw Error('busy');
      const undo=stageSync(localStorage,readerStorage,isStudyStorageKey,mutations,notes.length>0);
      const launcher=document.getElementById('pd-launcher');
      const wasInert=launcher?.inert;
      if(launcher)launcher.inert=true;
      try{
        for(const [store,k,,next] of mutations){
          if(next===null)store.removeItem(k);else store.setItem(k,next);
        }
        if(notes.length)await exchangeNotes(notes,undo.batch);
        // The local commit must precede the SQLite acknowledgement. On a
        // lost reply a new capture recognises the identical remote head.
        // Reverting after acknowledgement could upload a stale local copy.
        if(!notes.length)undo.commit();
      }catch(error){
        try{
          undo.rollback();
        }finally{if(launcher)launcher.inert=wasInert;}
        throw error;
      }
      if(undo.batch){
        // All writes have committed. If cleanup fails, the receipt lets
        // startup finish safely without rolling back just the cards.
        try{undo.commit();await forgetNoteReceipt();}catch{console.warn('Sync cleanup deferred to restart.');}
      }
      if(mutations.some(([store])=>store===readerStorage))finishSyncedReader();
      try{await call('applied',{entries,cursor:remote.cursor});}
      catch{console.warn('Sync committed locally. Acknowledgement deferred to the next exchange.');}
    });
    location.reload();
  }
  return {diff,unmatched,apply,hasChanges:!!(mutations.length||notes.length)};
}
