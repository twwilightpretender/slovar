import {commitProfile,packProfile,profileSettings,tutorConflict,unpackProfile} from '../core/profile-copy';
import {exportStudy,isStudyStorageKey,planStudyImport,readStudy} from '../core/study-storage';
import {archiveCounts,createResearchArchive} from './reader-archive';
import {readerIsEmpty,reviewReaderArchive} from './reader-archive-restore';
import {defaultLibrary} from './reader-files';
import {finishSyncedReader} from './reader-storage';

function studySnapshot(text:string){
 const writes=new Map<string,string>();
 const plan=planStudyImport({
  getItem:key=>writes.get(key)??null,
  removeItem:key=>{writes.delete(key);},
  setItem:(key,value)=>{writes.set(key,value);}
 },text);
 plan.apply();
 return {writes,count:plan.added};
}
export async function makeCopy(kind:'profile'|'reader'|'study'){
 const library=kind==='study'?undefined:await createResearchArchive(true);
 if(library)await reviewReaderArchive(library,()=>{},()=>false);
 if(kind==='reader')return library!;
 const study=exportStudy(localStorage);
 studySnapshot(study); // Ensure every card can be loaded on a new profile.
 return library?packProfile(profileSettings(localStorage),study,library):new Blob([study]);
}

class ProfileInUse extends Error {}
function requireNoCards(){
 if(readStudy(localStorage).length)throw new ProfileInUse();
}
function restart(){
 finishSyncedReader();
 location.reload();
}
export async function inspectCopy(bytes:Blob,kind:'profile'|'reader'|'study',step:(n:number)=>void){
 const profile=kind==='profile'?await unpackProfile(bytes):undefined;
 const study=profile?.study??(kind==='study'?new TextDecoder('utf-8',{fatal:true}).decode(await bytes.arrayBuffer()):undefined);
 const library=profile?.library??(kind==='reader'?bytes:undefined);
 // Check every part of the backup before offering even a partial transfer.
 const snapshot=study===undefined?undefined:studySnapshot(study);
 const reader=library?await reviewReaderArchive(library,(i,n)=>step(i/n),()=>false):undefined;
 const counts=reader&&archiveCounts(reader.manifest);
 const blank=!reader||!reader.manifest.notes.length&&JSON.stringify(reader.manifest.library)===JSON.stringify(defaultLibrary)
  &&reader.manifest.storage.every(([key,v])=>key==='reader-view-v1'||key==='reader-text-v1'&&!v);
 let empty=false,readerIssue=false,studyIssue=false,available=false,tutorBusy=false;
 let merge:ReturnType<typeof planStudyImport>|undefined;
 // A failure in a local store must not be reported as a bad password or
 // prevent safe use of an independent part of the validated backup.
 if(reader)try{empty=await readerIsEmpty();}catch{readerIssue=true;}
 if(snapshot)try{
  if(snapshot.count)merge=planStudyImport(localStorage,study!);
  if(profile){
   tutorBusy=tutorConflict(localStorage,profile.settings);
   available=empty&&!tutorBusy&&!readStudy(localStorage).length;
  }
 }catch{studyIssue=true;}
 const restoreReader=reader&&empty&&counts&&Object.values(counts).some(Boolean)?async()=>{
  await reader.restore(); // Rechecks the reader immediately before publication.
  restart();
 }:undefined;
 const restore=profile&&snapshot&&reader&&available?async()=>{
  requireNoCards();
  if(blank){
   if(!await readerIsEmpty())throw new ProfileInUse();
   requireNoCards();
   commitProfile(localStorage,isStudyStorageKey,snapshot.writes,profile.settings);
  }else await reader.restore(activate=>{
   requireNoCards();
   commitProfile(localStorage,isStudyStorageKey,snapshot.writes,profile.settings,activate);
  });
  restart();
 }:undefined;
 return {counts,count:snapshot?.count,readerIssue,studyIssue,tutorBusy,merge,restoreReader,restore};
}
