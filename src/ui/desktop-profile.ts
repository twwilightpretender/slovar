import {commitProfile,packProfile,profileSettings,tutorConflict,unpackProfile} from '../core/profile-copy';
import {exportStudy,isStudyStorageKey,planStudyImport,readStudy} from '../core/study-storage';
import {createResearchArchive} from './reader-archive';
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
export async function makeProfile(){
 const library=await createResearchArchive(true);
 await reviewReaderArchive(library,()=>{},()=>false);
 const study=exportStudy(localStorage);
 studySnapshot(study); // Ensure every card can be loaded on a new profile.
 return packProfile(profileSettings(localStorage),study,library);
}

class ProfileInUse extends Error {}
function requireNoCards(){
 if(readStudy(localStorage).length)throw new ProfileInUse();
}
export async function inspectProfile(bytes:Blob,step:(n:number)=>void){
 const {settings,study,library}=await unpackProfile(bytes);
 const {count,writes}=studySnapshot(study);
 const reader=await reviewReaderArchive(library,(i,n)=>step(i/n),()=>false);
 const {library:{documents},notes}=reader.manifest;
 const books=new Set(documents.map(d=>d.book?.id).filter(Boolean)).size;
 // A cards-only transfer should not consume the one available library restore.
 const blank=!notes.length&&JSON.stringify(reader.manifest.library)===JSON.stringify(defaultLibrary)
  &&reader.manifest.storage.every(([key,v])=>key==='reader-view-v1'||key==='reader-text-v1'&&!v);
 const tutorBusy=tutorConflict(localStorage,settings);
 // Only offer the alternative after validating the entire protected profile.
 // The plan holds no file handles and writes nothing until confirmation.
 let available=false,localIssue=false;
 let merge:ReturnType<typeof planStudyImport>|undefined;
 try{
  available=!tutorBusy&&await readerIsEmpty()&&!readStudy(localStorage).length;
  if(!available&&count)merge=planStudyImport(localStorage,study);
 }catch{localIssue=true;} // Local data or capacity, not a bad password.
 return {available,localIssue,tutorBusy,merge,books,notes:notes.length,count,async restore(){
  requireNoCards();
  if(blank){
   if(!await readerIsEmpty())throw new ProfileInUse();
   requireNoCards();
   commitProfile(localStorage,isStudyStorageKey,writes,settings);
  }else await reader.restore(activate=>{
   requireNoCards();
   commitProfile(localStorage,isStudyStorageKey,writes,settings,activate);
  });
  finishSyncedReader();
  location.reload();
 }};
}
