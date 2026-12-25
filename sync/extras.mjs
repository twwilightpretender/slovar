// Only keys on this list may cross profiles. Do not copy URLs, credentials,
// local IDs, arbitrary preferences, text, PDF bytes or ambient audio.
import {readDesign,designKey,recordKey,readRecord,woodKey,availableFinish} from '../src/core/room-record.ts';
import {readFriendship} from '../src/ui/cat-behavior.ts';
import {readLife} from '../src/ui/cat-life.ts';
import {readTutor,encodeTutor,tutorKey} from '../src/core/tutor-plan.ts';
import {group,total} from './groups.mjs';

const json=JSON.stringify;
const room=new Map([
 ['room/design',[designKey,readDesign]],['room/wood',[woodKey,v=>String(availableFinish(Number(v),12))]],
 ['room/peak',[recordKey,v=>String(readRecord(v))]],['room/name',['pd-cat-name',v=>v]],
 ['room/bond',['pd-cat-friendship-v1',readFriendship]],['room/life',['pd-cat-life-v1',readLife]],
]);
const countsKey='pd-sync-lesson-counts-v1';
const keys=['sessions','perfect','exams'];
function check(ok){if(!ok)throw Error('Invalid profile value');}
function cleanRoom(name,raw){
  check(typeof raw==='string'&&raw.length<=2048);
  if(name==='room/name')check(raw.length<=256&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(raw));
  return room.get(name)[1](raw);
}
export function extrasSnapshot(store,consent){
  const names=[];
  if(consent.room)for(const [k] of room.values())names.push(k);
  if(consent.tutor)names.push(tutorKey,countsKey);
  return new Map(names.map(key=>[key,store.getItem(key)]));
}
function tutorOf(raw){
  if(raw!=null)check(raw.length<=180000&&typeof JSON.parse(raw)==='object');
  return readTutor(raw);
}
// Existing (possibly restored) totals are a common floor. From first pairing
// onward each device advances only its own component, even when offline.
export function sharedEntries(snapshot,refs,device){
  const entries=new Map();
  for(const [name,[k]] of room){
    const raw=snapshot.get(k);
    if(raw!=null)entries.set(name,cleanRoom(name,raw));
  }
  const raw=snapshot.get(tutorKey);
  if(raw!=null){
    const state=tutorOf(raw);
    const {goal,minutes,language,misses}=state;
    entries.set('tutor/settings',{goal,minutes,language});
    entries.set('tutor/misses',misses);
    const data=JSON.parse(snapshot.get(countsKey)||'null')??{base:keys.map(k=>state[k])};
    const baseline=total(data);
    check(/^[0-9a-f]{64}$/.test(device));
    const delta=keys.map((k,i)=>Math.max(0,state[k]-baseline[i]));
    if(delta.some(Boolean))data[device]=delta.map((d,i)=>d+(data[device]?.[i]??0));
    entries.set('tutor/awards',data);
    for(const c of state.courses){
      const fingerprint=c.book===':sample'?'sample':refs.get(c.book);
      if(!fingerprint)continue;
      entries.set('tutor/'+c.language+':'+fingerprint,{read:c.read,passed:c.passed,last:c.last});
    }
  }
  return entries;
}
export function projectExtras(snapshot,refs,remote,unmatched){
  const after=new Map(snapshot);
  const local=new Map([...refs].map(([id,f])=>[f,id]));
  local.set('sample',':sample');
  const state=tutorOf(snapshot.get(tutorKey));
  let changed=false;
  for(const [name,value] of remote){
    if(room.has(name)){
      const [k]=room.get(name);
      if(!snapshot.has(k))continue;
      const raw=typeof value==='string'?value:json(value);
      check(json(cleanRoom(name,raw))===json(value));
      after.set(k,raw);
    }else if(group(name)==='tutor'&&snapshot.has(tutorKey)){
      if(name==='tutor/settings'){
        const {language,goal,minutes}=tutorOf(json(value));
        check(json({goal,minutes,language})===json(value));
        Object.assign(state,{language,goal,minutes});
      }else if(name==='tutor/misses'){
        check(json(tutorOf(json({misses:value})).misses)===json(value));
        state.misses=value;
      }else if(name==='tutor/awards'){
        const totals=total(value);
        keys.forEach((key,i)=>state[key]=totals[i]);
        after.set(countsKey,json(value));
      }else{
        const [language,fingerprint]=name.slice(6).split(':');
        const book=local.get(fingerprint);
        if(!book){unmatched.push(name);continue;}
        const {read,passed,last}=value;
        const c=tutorOf(json({courses:[{book,language,read,passed,last}]})).courses[0];
        check(c&&json({read:c.read,passed:c.passed,last:c.last})===json(value));
        const i=state.courses.findIndex(s=>s.language===language&&s.book===book);
        if(i<0){
          if(state.courses.length>=30){unmatched.push(name);continue;}
          state.courses.push(c);
        }else state.courses[i]=c;
        if(!state.book)state.book=book;
      }
      changed=true;
    }
  }
  if(changed)after.set(tutorKey,encodeTutor(state));
  return after;
}
export {countsKey,tutorKey};
