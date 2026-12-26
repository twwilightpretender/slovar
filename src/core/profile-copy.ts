// The enclosing .pdbak authenticates the whole payload. Keep large PDFs as
// Blob slices. The two length-prefixed UTF-8 fields can be inspected separately.
import {platinumPreferences,validPlatinumPreference} from './platinum-preferences.ts';
import {tutorKey,readTutor,encodeTutor} from './tutor-plan.ts';
import {readFriendship} from '../ui/cat-behavior.ts';
import {readDesign,designKey,recordKey,readRecord,woodKey,availableFinish} from './room-record.ts';
import {readLife} from '../ui/cat-life.ts';

const magic='PLPROF01',head=16,MiB=1024*1024;
const room=[tutorKey,designKey,recordKey,woodKey,'pd-cat-name','pd-cat-friendship-v1','pd-cat-life-v1','pd-room-ambience-v1',
 'platinum-start-v1','platinum-discover-v1'];
const keys=new Set<string>([...platinumPreferences,...room]);
type Pair=[string,string];
function tutorSettings(raw:string){
 if(raw.length>180000)throw Error('Invalid tutor progress size');
 // readTutor tolerates a broken preference at app startup. A backup must
 // never turn that fallback into a successful export of empty progress.
 const value=JSON.parse(raw);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid tutor progress');
 const tutor=readTutor(raw);
 // Missing fields are normal in older copies. A present counter, missed
 // word or course must not silently disappear in the tolerant startup parser.
 for(const k of ['sessions','perfect','exams'] as const)
  if(value[k]!==undefined&&value[k]!==tutor[k])throw Error('Invalid tutor counter');
 if(value.misses!==undefined&&JSON.stringify(value.misses)!==JSON.stringify(tutor.misses))
  throw Error('Invalid tutor mistakes');
 if(value.courses!==undefined){
  if(!Array.isArray(value.courses)||value.courses.length!==tutor.courses.length)throw Error('Invalid tutor course');
  for(const [i,course] of tutor.courses.entries()){
   const original=value.courses[i];
   if(original.last!==undefined&&original.last!==course.last||
     original.read!==undefined&&JSON.stringify(original.read)!==JSON.stringify(course.read))
    throw Error('Invalid tutor history');
  }
 }
 return tutor;
}
function check(value:unknown):Pair[]{
 if(!Array.isArray(value)||value.length>keys.size)throw Error('Invalid settings');
 const seen=new Set<string>();
 return value.map(row=>{
  if(!Array.isArray(row)||row.length!==2)throw Error('Invalid preference');
  const [key,raw]=row;
  if(!keys.has(key)||seen.has(key)||typeof raw!=='string')throw Error('Unknown preference');
  seen.add(key);
  if(key===tutorKey)return [key,encodeTutor(tutorSettings(raw))];
  if(room.includes(key)){
   if(raw.length>2048)throw Error('Invalid preference size');
   if(key===designKey)return [key,JSON.stringify(readDesign(raw))];
   if(key===recordKey)return [key,String(readRecord(raw))];
   if(key===woodKey)return [key,String(availableFinish(Number(raw),12))];
   if(key==='pd-cat-name'){
    if(raw.length>256||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(raw))throw Error('Invalid name');
   }else{
    const v=JSON.parse(raw);
    if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid choices');
    if(key==='pd-cat-friendship-v1')return [key,JSON.stringify(readFriendship(raw))];
    if(key==='pd-cat-life-v1')return [key,JSON.stringify(readLife(raw))];
    const fields=key==='pd-room-ambience-v1'?['music','rain','fire','paper']:
     key==='platinum-start-v1'?['target','continueBook','discover','everywhere']:['lang','level','time'];
    for(const [k,s] of Object.entries(v))if(!fields.includes(k)||(key==='pd-room-ambience-v1'?
      typeof s!=='boolean':typeof s!=='string'||!/^[a-zA-Z0-9]{0,20}$/.test(s)))throw Error('Invalid choices');
   }
  }else if(!validPlatinumPreference(key,raw))throw Error('Invalid preference');
  return [key,raw];
 });
}
export function profileSettings(store:Pick<Storage,'getItem'>){
 return check([...keys].flatMap(k=>{
  const v=store.getItem(k);
  return v===null||(!room.includes(k)&&!validPlatinumPreference(k,v))?[]:[[k,v]];
 }));
}
function checkSizes(a:number,b:number,c:number){
 if(a<2||a>MiB||b<2||b>16*MiB||c<12||c>1024*MiB)throw Error('Invalid profile length');
}
export function packProfile(settings:Pair[],study:string,library:Blob){
 const a=new Blob([JSON.stringify(check(settings))]),b=new Blob([study]);
 checkSizes(a.size,b.size,library.size);
 const fields=new DataView(new ArrayBuffer(8));
 fields.setUint32(0,a.size);fields.setUint32(4,b.size);
 return new Blob([magic,fields.buffer,a,b,library]);
}
export async function unpackProfile(file:Blob){
 const buffer=await file.slice(0,head).arrayBuffer(),fields=new DataView(buffer);
 const decode=new TextDecoder('utf-8',{fatal:true});
 if(buffer.byteLength!==head||decode.decode(buffer.slice(0,8))!==magic)throw Error('Invalid profile header');
 const a=fields.getUint32(8),b=fields.getUint32(12);
 checkSizes(a,b,file.size-head-a-b);
 const text=async(start:number,length:number)=>decode.decode(await file.slice(start,start+length).arrayBuffer());
 return {settings:check(JSON.parse(await text(head,a))),study:await text(head+a,b),library:file.slice(head+a+b)};
}

// The reader has a single commit point, publication of its active generation.
// Record only the previous settings and *empty* study slots, never the books
// or a second set of cards. On a crash, recover before starting the renderer.
const journal='platinum-profile-pending-v1';
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type StudyKey=(k:string)=>boolean;
type Original=[string,string|null];
// Sample lessons can be completed without adding a single card or book.
// Older profiles that omit the tutor key leave that local progress intact.
export function tutorConflict(store:Pick<Storage,'getItem'>,settings:Pair[]){
 const incoming=settings.find(([k])=>k===tutorKey);
 if(!incoming)return false;
 const raw=store.getItem(tutorKey);
 if(raw===null||incoming[1]===raw)return false;
 try{
  const t=tutorSettings(raw);
  return !!(t.sessions||t.perfect||t.exams||t.misses.length||t.courses.some(c=>c.read.length||c.last));
 }catch{return true;} // Preserve a damaged local record for recovery.
}
export function recoverProfile(store:Store,isStudy:StudyKey,active:boolean){
 const raw=store.getItem(journal);
 if(raw===null)return;
 if(!active){
  const before:Original[]=JSON.parse(raw);
  if(!Array.isArray(before)||!before.every(r=>Array.isArray(r)&&r.length===2&&typeof r[0]==='string'&&
    (isStudy(r[0])?(r[1]===null||r[1]==='[]'):keys.has(r[0])&&(r[1]===null||typeof r[1]==='string'))))
   throw Error('Invalid recovery journal');
  if(new Set(before.map(([key])=>key)).size!==before.length)throw Error('Duplicate recovery key');
  // Undo the writes in reverse. Never delete an intact setting just to put
  // it back, especially when that exact key is failing to accept writes.
  for(const [key,value] of before.reverse()){
   if(store.getItem(key)===value)continue;
   if(value===null)store.removeItem(key);else store.setItem(key,value);
  }
 }
 store.removeItem(journal);
}
export function commitProfile(store:Store,isStudy:StudyKey,study:Map<string,string>,settings:Pair[],activate?:()=>void){
 if(store.getItem(journal)!==null)throw Error('Pending profile');
 const choices=check(settings);
 if(tutorConflict(store,choices))throw Error('Occupied tutor progress');
 const writes=[...study,...choices];
 const before:Original[]=writes.map(([k])=>{
  const v=store.getItem(k);
  if(study.has(k)&&(!isStudy(k)||v!==null&&v!=='[]'))throw Error('Occupied study slot');
  return [k,v];
 });
 store.setItem(journal,JSON.stringify(before));
 try{
  for(const [key,value] of writes)store.setItem(key,value);
  if(activate)activate();
  else store.removeItem(journal); // Cards only. Journal removal is the commit point.
 }catch(error){
  recoverProfile(store,isStudy,false);
  throw error;
 }
 try{store.removeItem(journal);}catch{/* Activation succeeded. Finish cleanup on launch. */}
}
