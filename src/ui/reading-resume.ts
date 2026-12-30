import {libraryKey,parseReaderLibrary,textKey} from './reader-files';
import {readerStorage} from './reader-storage';

// Read the current profile only. The empty bootstrap document has a title too.
export function resumeTarget(english:boolean){
 try{
   const library=parseReaderLibrary(readerStorage.getItem(libraryKey));
   const doc=library.documents.find(d=>d.id===library.active);
   if(!doc||(!doc.book&&!readerStorage.getItem(textKey(doc.id))?.trim()))return;
   const title=doc.book?.title||doc.title;
   return {id:doc.id,title:english&&title==='Текст для чтения'?'Reading text':title};
 }catch{return;}
}
