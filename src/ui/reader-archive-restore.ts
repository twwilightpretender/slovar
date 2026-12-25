import {uiEnglish} from './locale';
import {decodeArchive,isArchiveStorageKey,type ArchiveManifest} from './reader-archive-format';
import {addArchiveRows,bookDatabase,fillArchiveStore,noteDatabase,recoverReaderArchive} from './reader-archive-database';
import {withBookOperationLock} from './reader-book-journal';
import {countBookRecords} from './reader-book-store';
import {countNotes} from './reader-research-store';
import {defaultLibrary,libraryKey,parseReaderLibrary,type ReaderDocument} from './reader-files';
import {hasRestoredReader,readerStorage,stageReaderProfile} from './reader-storage';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const mismatch=()=>Error(say('Разделы, пометки или оригинал PDF не совпадают.','The book sections, annotations or original PDF do not match.'));
type Archive=Awaited<ReturnType<typeof decodeArchive>>;

// A default empty editor may already have saved its view and preferences.
// Even notes left over from deleted books or a stray section block import.
export async function readerIsEmpty(){
  if(hasRestoredReader()||await countBookRecords()||await countNotes())return false;
  const raw=readerStorage.getItem(libraryKey);
  if(raw!==null&&JSON.stringify(parseReaderLibrary(raw))!==JSON.stringify(defaultLibrary))return false;
  return !readerStorage.keys().some(key=>{
    if(key.startsWith('reader-book-operation-v1:'))return true;
    if(!isArchiveStorageKey(key)||key==='reader-preferences-v1'||key==='reader-view-v1')return false;
    return key!=='reader-text-v1'||!!readerStorage.getItem(key);
  });
}
async function requireEmpty(){
  if(!await readerIsEmpty())throw Error(say('Нужен пустой профиль читалки. Существующие данные сохранены.','The reader needs an empty profile. Your existing data is safe.'));
}

function checkLinks(m:ArchiveManifest){
  const library=parseReaderLibrary(JSON.stringify(m.library));
  const groups=new Map<string,ReaderDocument[]>();
  const refs=new Map<string,Map<string,string>>();
  const text=new Map(m.sections.map(s=>[s.id,s.text]));
  let linked=0;
  for(const doc of library.documents){
    if(!doc.book)continue;
    linked++;
    const docs=groups.get(doc.book.id)??[];
    docs.push(doc);groups.set(doc.book.id,docs);
  }
  if(linked!==m.sections.length)throw mismatch();
  for(const n of m.notes){
    if(!n.pdf||!text.has(String(n.documentId)))continue; // Notes from deleted books are retained.
    const mark=n.pdf as {kind:string;unmatched?:boolean;ref?:string};
    if(mark.kind!=='Text'&&!mark.unmatched&&text.get(n.documentId as string)!.slice(n.start as number,n.end as number)!==n.quote)
      throw mismatch();
    if(mark.ref){
      const id=n.bookId as string,bookRefs=refs.get(id)??new Map<string,string>();
      if(bookRefs.has(mark.ref))throw mismatch();
      bookRefs.set(mark.ref,n.page+':'+mark.kind);refs.set(id,bookRefs);
    }
  }
  return {groups,text,refs};
}

export async function reviewReaderArchive(file:Blob,progress:(index:number,total:number)=>void,cancelled:()=>boolean){
  const archive=await decodeArchive(file),{manifest:m,pdfs}=archive;
  const {groups,text,refs}=checkLinks(m);
  for(const [i,pdf] of pdfs.entries()){
    if(cancelled())throw Error('Cancelled');
    progress(i+1,pdfs.length);
    const docs=groups.get(m.pdfs[i].bookId)?.sort((a,b)=>a.book!.number-b.book!.number);
    if(!docs||docs[0].book!.format!=='pdf')throw mismatch();
    const {importPdf}=await import('./reader-pdf');
    const {parts,annotations}=await importPdf(new File([pdf],'original.pdf',{type:'application/pdf'}),()=>{},cancelled);
    if(parts.length!==docs.length||parts.some((part,j)=>{
      const doc=docs[j],book=doc.book!;
      return part.page!==book.page||part.part!==book.part||part.totalParts!==book.totalParts||
        part.pageLabel!==book.pageLabel||text.get(doc.id)!==part.text;
    }))throw mismatch();
    // An editable reference must still identify the same kind of annotation
    // on the same PDF page, even if its comment was edited in the reader.
    const expected=refs.get(m.pdfs[i].bookId);
    if(expected){
      for(const {part,pdf:mark} of annotations){
        if(mark.ref&&expected.get(mark.ref)===parts[part].page+':'+mark.kind)expected.delete(mark.ref);
      }
      if(expected.size)throw mismatch();
    }
  }
  return {manifest:m,restore:(commit?:Commit)=>restoreReaderArchive(archive,commit)};
}

async function writeArchive(archive:Archive,base:string){
  const {manifest:m,pdfs}=archive;
  await fillArchiveStore(base,bookDatabase,async db=>{
    await addArchiveRows(db,bookDatabase.store,m.sections);
    // Detach one PDF at a time. Keep Blob storage for lazy reads of large
    // libraries, falling back to bytes for ephemeral WebKit profiles.
    for(const [i,pdf] of pdfs.entries()){
      const {bookId,size,type}=m.pdfs[i],bytes=await pdf.arrayBuffer();
      if(bytes.byteLength!==size)throw mismatch();
      const save=(blob:Blob|ArrayBuffer)=>addArchiveRows(db,bookDatabase.store,[{id:'pdf:'+bookId,bookId,blob}]);
      try{await save(new Blob([bytes],{type}));}catch(error){
        if(!(error instanceof DOMException)||error.name!=='UnknownError')throw error;
        await save(bytes);
      }
    }
  });
  await fillArchiveStore(base,noteDatabase,db=>addArchiveRows(db,noteDatabase.store,m.notes));
  for(const [key,value] of m.storage)localStorage.setItem(base+key,value);
  localStorage.setItem(base+libraryKey,JSON.stringify(m.library));
}

type Commit=(activate:()=>void)=>void;
async function restoreReaderArchive(archive:Archive,commit?:Commit){
  await withBookOperationLock(async()=>{
    await recoverReaderArchive();
    await requireEmpty();
    const staged=stageReaderProfile();
    try{
      await writeArchive(archive,staged.base);
      await requireEmpty();
      if(commit)commit(staged.activate);
      else staged.activate();
    }catch(error){
      await recoverReaderArchive();
      throw error;
    }
  });
}
