import {clockKey,shelfKey,validReadingTime,validPosition,validShelfId} from './reader-shelf-model.ts';
// Uncompressed Blob container: 8-byte magic, uint32 LE manifest length, UTF-8
// JSON manifest, then consecutive original PDF blobs. Never base64 encode PDFs.
export const ARCHIVE_LIMITS={manifest:64*1024*1024,total:1024*1024*1024,records:20000,text:16*1024*1024};
const magic='SLVRAR01';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const docId=(v:unknown)=>typeof v==='string'&&(v==='legacy'||uuid.test(v));
const fail=():never=>{throw new Error('Некорректный или неподдерживаемый исследовательский архив.');};
type Obj=Record<string,unknown>;
function object(v:unknown,required:string[],optional:string[]=[]):Obj{
  if(!v||typeof v!=='object'||Array.isArray(v))return fail();
  const o=v as Obj;
  if(required.some(k=>!Object.hasOwn(o,k))||Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))return fail();
  return o;
}
function string(v:unknown,max=4096):asserts v is string{if(typeof v!=='string'||v.length>max)return fail();}
function integer(v:unknown,min=0,max=1e9):asserts v is number{if(!Number.isSafeInteger(v)||(v as number)<min||(v as number)>max)return fail();}
function list(v:unknown):unknown[]{if(!Array.isArray(v)||v.length>ARCHIVE_LIMITS.records)return fail();return v;}
function unique(values:unknown[]){if(new Set(values).size!==values.length)return fail();}
function safeTree(v:unknown,depth=0,budget={characters:0}):void{
  if(depth>16)return fail();
  if(typeof v==='string'){
    string(v,ARCHIVE_LIMITS.text);budget.characters+=v.length;
    if(budget.characters>ARCHIVE_LIMITS.manifest)return fail();return;
  }
  if(typeof v==='number'&&!Number.isFinite(v))return fail();
  if(v&&typeof v==='object'){
    if(Array.isArray(v)){list(v).forEach(x=>safeTree(x,depth+1,budget));return;}
    for(const [k,x] of Object.entries(v)){
      if(['__proto__','prototype','constructor'].includes(k))return fail();
      safeTree(x,depth+1,budget);
    }
  }
}
export interface ArchiveManifest {
  format:'slovar-research'; version:1; created:string;
  library:{active:string;documents:Array<{id:string;title:string;book?:{id:string;format?:string}}>};
  storage:Array<[string,string]>;
  sections:Array<{id:string;bookId:string;text:string}>;
  notes:Array<Record<string,unknown>>;
  pdfs:Array<{bookId:string;size:number;type:string}>;
}
const localKey=/^(?:reader-(?:text|view)-v1(?::(?:legacy|[0-9a-f-]{36}))?|reader-preferences-v1|reader-(?:book-language-v1|pdf-mode|book-position-v1|bookmarks-v1):[0-9a-f-]{36})$/;
const choiceKey=/^reader-(?:known-v1:(?:fr|de|en)|skip-v1:(?:fr|de|en):[a-z0-9]{1,7})$/;
export function isProfileViewKey(key:string){
  return /^(?:reader-appearance-v1|reader-parallel-v1):(?:legacy|[0-9a-f-]{36})$/.test(key)&&docId(key.split(':')[1]);
}
export function isArchiveStorageKey(key:string){
  if(key===clockKey)return true;
  if(key.startsWith(shelfKey))return validShelfId(key.slice(shelfKey.length));
  if(choiceKey.test(key))return true;
  if(!localKey.test(key))return false;
  const suffix=key.split(':')[1];
  return suffix===undefined||uuid.test(suffix);
}

export function validateManifest(value:unknown):ArchiveManifest{
  safeTree(value);
  const m=object(value,['format','version','created','library','storage','sections','notes','pdfs']);
  if(m.format!=='slovar-research'||m.version!==1)return fail();
  string(m.created,64);if(!Number.isFinite(Date.parse(m.created)))return fail();
  const lib=object(m.library,['active','documents']);
  const docs=list(lib.documents).map(v=>{
    const d=object(v,['id','title'],['author','source','book']);
    if(!docId(d.id))return fail();string(d.title);
    for(const k of ['author','source'])if(d[k]!==undefined)string(d[k]);
    if(d.book!==undefined){
      const b=object(d.book,['id','title','chapter','path','part','totalParts','number','total'],['language','format','page','pageLabel','sourceName','publication']);
      if(typeof b.id!=='string'||!uuid.test(b.id))return fail();
      for(const k of ['title','chapter','path','language','pageLabel','sourceName','publication'])if(b[k]!==undefined)string(b[k]);
      for(const k of ['part','totalParts','number','total'])integer(b[k],1,20000);
      if((b.part as number)>(b.totalParts as number)||(b.number as number)>(b.total as number))return fail();
      if(b.format!==undefined&&b.format!=='epub'&&b.format!=='pdf')return fail();
      if(b.page!==undefined)integer(b.page,1,100000);
      if(b.format==='pdf'&&b.page===undefined)return fail();
    }
    return d;
  });
  unique(docs.map(d=>d.id));if(!docs.some(d=>d.id===lib.active))return fail();
  const docMap=new Map(docs.map(d=>[d.id,d]));
  const groups=new Map<unknown,Obj[]>();
  for(const d of docs)if(d.book){const b=d.book as Obj;const group=groups.get(b.id)??[];group.push(b);groups.set(b.id,group);}
  for(const group of groups.values()){
    unique(group.map(b=>b.number));
    if(group.some(b=>b.total!==group.length||b.format!==group[0].format))return fail();
  }
  const sections=list(m.sections).map(v=>{
    const s=object(v,['id','bookId','text']);
    if(!docId(s.id)||s.id==='legacy'||typeof s.bookId!=='string'||!uuid.test(s.bookId))return fail();
    string(s.text,ARCHIVE_LIMITS.text);return s;
  });
  unique(sections.map(s=>s.id));
  const sectionMap=new Map(sections.map(s=>[s.id,s]));
  for(const d of docs){
    if(d.book){const b=d.book as Obj;if(sectionMap.get(d.id)?.bookId!==b.id)return fail();}
    else if(sectionMap.has(d.id))return fail();
  }
  const storage=list(m.storage).map(v=>{
    if(!Array.isArray(v)||v.length!==2)return fail();
    const [key,raw]=v;string(key,160);string(raw,ARCHIVE_LIMITS.text);
    if(!isArchiveStorageKey(key)&&!isProfileViewKey(key))return fail();
    if(key.startsWith('reader-text-v1'))return v;
    if(key.startsWith('reader-book-language-v1:')){if(!['fr','de','en','la','grc','none'].includes(raw))return fail();return v;}
    if(key.startsWith('reader-pdf-mode:')){if(!['text','original'].includes(raw))return fail();return v;}
    let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return fail();}safeTree(parsed);
    if(key===clockKey){
      if(!validReadingTime(parsed))return fail();
    }else if(key.startsWith(shelfKey)){
      const id=key.slice(shelfKey.length);
      if(!validPosition(parsed)||(!groups.has(id)&&(!docMap.has(id)||docMap.get(id)?.book)))return fail();
    }else if(choiceKey.test(key)){
      const words=list(parsed);
      for(const word of words){
        string(word,256);
        if(!word.trim()||/[\u0000-\u001f]/u.test(word))return fail();
      }
      unique(words);
    }else if(key.startsWith('reader-bookmarks-v1:')){
      const marks=list(parsed).map(x=>{
        const mark=object(x,['id','documentId','offset','title','created']);
        if(typeof mark.id!=='string'||!uuid.test(mark.id)||!docId(mark.documentId))return fail();
        integer(mark.offset);string(mark.title);string(mark.created,64);return mark;
      });
      unique(marks.map(x=>x.id));
      const bookId=key.slice('reader-bookmarks-v1:'.length);
      for(const mark of marks){const d=docMap.get(mark.documentId);if(!d||!(d.book as Obj)?.id|| (d.book as Obj).id!==bookId||
        (mark.offset as number)>(sectionMap.get(mark.documentId)?.text as string).length)return fail();}
    }else if(key.startsWith('reader-book-position-v1:')){
      const p=object(parsed,['documentId','fraction']);
      if(!docId(p.documentId)||typeof p.fraction!=='number'||p.fraction<0||p.fraction>1||
        (docMap.get(p.documentId)?.book as Obj)?.id!==key.slice('reader-book-position-v1:'.length))return fail();
    }else if(key.startsWith('reader-parallel-v1:')){
      const p=object(parsed,['target','linked','shift','position']);
      if(!docId(p.target)||p.target===key.split(':')[1]||typeof p.linked!=='boolean'||
         !Number.isFinite(p.shift)||!Number.isFinite(p.position))return fail();
    }else if(key.startsWith('reader-appearance-v1:')){
      const p=object(parsed,['tone','color','scans','family','line','size','zoom']);
      if(typeof p.tone!=='string'||!/^[a-zA-Z]{1,24}$/.test(p.tone)||
         typeof p.color!=='string'||!/^#[0-9a-f]{6}$/i.test(p.color)||typeof p.scans!=='boolean'||
         !['default','serif','sans'].includes(String(p.family))||!Number.isFinite(p.line)||
         !Number.isFinite(p.size)||!Number.isFinite(p.zoom))return fail();
    }else if(key==='reader-preferences-v1'){
      const p=object(parsed,['size','width']);
      if(p.size!==null&&(typeof p.size!=='number'||p.size<8||p.size>100))return fail();
      if(typeof p.width!=='number'||p.width<0||p.width>100)return fail();
    }else{
      const p=object(parsed,[],['opened','editing','readingScroll','editorScroll','caret','wordOffset','pdfScroll','pdfLeft','pdfZoom','french','german','english','classical']);
      for(const [k,v] of Object.entries(p)){
        if(k==='classical'){if(v!=='la'&&v!=='grc')return fail();}
        else if(['opened','editing','french','german','english'].includes(k)){if(typeof v!=='boolean')return fail();}
        else if(typeof v!=='number'||v< (k==='wordOffset'?-1:0)||v>1e9)return fail();
      }
    }
    return v;
  });
  unique(storage.map(v=>v[0]));
  const notes=list(m.notes).map(v=>{
    const n=object(v,['id','documentId','title','language','start','end','quote','before','after','comment','created','updated'],
      ['author','source','bookId','chapter','path','page','pageLabel','part','revision','pdf']);
    if(typeof n.id!=='string'||!uuid.test(n.id)||!docId(n.documentId))return fail();
    for(const k of ['title','language','author','source','chapter','path','pageLabel','created','updated'])if(n[k]!==undefined)string(n[k]);
    for(const k of ['quote','before','after','comment'])string(n[k],ARCHIVE_LIMITS.text);
    integer(n.start);integer(n.end);if((n.quote as string).length!==n.end-n.start)return fail();
    if(n.pdf!==undefined){
      const mark=object(n.pdf,['kind','color','coords'],['ref','locked','unmatched']);
      if(n.page===undefined||!n.bookId||typeof mark.kind!=='string'||!['Text','Highlight','Underline'].includes(mark.kind))return fail();
      const coords=list(mark.coords);
      if(!coords.length||coords.length>16000||coords.some(x=>typeof x!=='number'||Math.abs(x)>=1e8))return fail();
      if(typeof mark.color!=='string'||!/^#[0-9a-f]{6}$/i.test(mark.color))return fail();
      if(mark.ref!==undefined&&(typeof mark.ref!=='string'||!/^\d{1,12}R\d{0,6}$/.test(mark.ref)))return fail();
      for(const k of ['locked','unmatched'])if(mark[k]!==undefined&&(!mark.ref||typeof mark[k]!=='boolean'))return fail();
      if(mark.kind==='Text'?coords.length!==2||n.start!==0||n.end!==0:coords.length%8||!n.quote&&!mark.unmatched)return fail();
    }else if(!n.quote)return fail();
    if(n.bookId!==undefined&&(typeof n.bookId!=='string'||!uuid.test(n.bookId)))return fail();
    for(const k of ['page','part','revision'])if(n[k]!==undefined)integer(n[k],1);
    // Orphan/deleted-document notes and stale anchors are valid historical data.
    const d=docMap.get(n.documentId);
    if(d?.book&&n.bookId!==(d.book as Obj).id)return fail();
    if(n.pdf&&d&&((d.book as Obj)?.format!=='pdf'||(d.book as Obj).page!==n.page))return fail();
    return n;
  });unique(notes.map(n=>n.id));
  const pdfs=list(m.pdfs).map(v=>{
    const p=object(v,['bookId','size','type']);
    if(typeof p.bookId!=='string'||!uuid.test(p.bookId))return fail();
    if(groups.has(p.bookId)&&groups.get(p.bookId)![0].format!=='pdf')return fail();
    integer(p.size,1,ARCHIVE_LIMITS.total);string(p.type,128);return p;
  });unique(pdfs.map(p=>p.bookId));
  return value as ArchiveManifest;
}

export async function encodeArchive(manifest:ArchiveManifest,pdfs:Blob[]):Promise<Blob>{
  validateManifest(manifest);
  if(pdfs.length!==manifest.pdfs.length||pdfs.some((b,i)=>b.size!==manifest.pdfs[i].size||b.type!==manifest.pdfs[i].type))return fail();
  const json=new TextEncoder().encode(JSON.stringify(manifest));
  if(json.length>ARCHIVE_LIMITS.manifest)return fail();
  const header=new Uint8Array(12);header.set(new TextEncoder().encode(magic));new DataView(header.buffer).setUint32(8,json.length,true);
  const blob=new Blob([header,json,...pdfs],{type:'application/x-slovar-research'});
  if(blob.size>ARCHIVE_LIMITS.total)return fail();return blob;
}
export async function decodeArchive(blob:Blob):Promise<{manifest:ArchiveManifest;pdfs:Blob[]}>{
  if(blob.size<12||blob.size>ARCHIVE_LIMITS.total)return fail();
  const header=new Uint8Array(await blob.slice(0,12).arrayBuffer());
  if(new TextDecoder().decode(header.slice(0,8))!==magic)return fail();
  const size=new DataView(header.buffer).getUint32(8,true);
  if(size>ARCHIVE_LIMITS.manifest||size>blob.size-12)return fail();
  let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await blob.slice(12,12+size).arrayBuffer()));}catch{return fail();}
  const manifest=validateManifest(value);let offset=12+size;
  const pdfs=manifest.pdfs.map(p=>{const start=offset;offset+=p.size;if(offset>blob.size)return fail();return blob.slice(start,offset,p.type);});
  if(offset!==blob.size)return fail();return {manifest,pdfs};
}
