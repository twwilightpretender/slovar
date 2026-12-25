// Adapt desktop exports to an opt-in set of records. The library bytes and
// device-specific paths stay here. No operation replaces a live profile.

import {group} from './groups.mjs';
import {validCard} from '../src/core/flashcards.ts';
import {decodeArchive,encodeArchive,validateManifest} from '../src/ui/reader-archive-format.ts';
function check(ok){if(!ok)throw Error('Invalid sync content');}

function cardsOf(archive){
  check(archive?.format==='platinum-study'&&archive.version===1&&Array.isArray(archive.cards));
  check(archive.cards.every(validCard)&&new Set(archive.cards.map(c=>c.id)).size===archive.cards.length);
  return new Map(archive.cards.map(c=>[c.id,c]));
}
const key=(id,field)=>'reader-'+field+'-v1'+(id==='legacy'?'':':'+id);
const parse=(map,k,fallback)=>map.has(k)?JSON.parse(map.get(k)):fallback;
async function hash(text){
  const bytes=typeof text==='string'?new TextEncoder().encode(text):text;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function index(manifest,pdfs){
  const sections=new Map(manifest.sections.map(s=>[s.id,s.text]));
  const storage=new Map(manifest.storage),local=new Map(),books=new Map(),references=new Map();
  for(const doc of manifest.library.documents){
    const group=doc.book?.id??doc.id;
    if(!local.has(group))local.set(group,[]);
    local.get(group).push(doc);
  }
  for(const [id,docs] of local){
    docs.sort((a,b)=>(a.book?.number??0)-(b.book?.number??0));
    const text=docs.map(d=>d.book?sections.get(d.id):storage.get(key(d.id,'text'))??'');
    const pdfIndex=manifest.pdfs.findIndex(p=>p.bookId===id);
    const chunks=[];
    if(pdfIndex!==-1){
      const pdf=pdfs[pdfIndex],size=1024*1024;
      for(let pos=0;pos<pdf.size;pos+=size)chunks.push(await hash(await pdf.slice(pos,pos+size).arrayBuffer()));
    }else if(!text.some(Boolean))continue;
    const sectionsHash=[];
    for(const section of text)sectionsHash.push(await hash(section));
    const fingerprint=await hash(JSON.stringify([docs[0].book?.format??'txt',sectionsHash,chunks]));
    // Ambiguous duplicate copies are never picked by title or by index.
    if(books.has(fingerprint)){books.set(fingerprint,null);continue;}
    books.set(fingerprint,{docs,text,id});
    docs.forEach((doc,i)=>references.set(doc.id,{fingerprint,i}));
  }
  return {storage,books,references};
}
export async function collect(study,archive,{cards=false,reading=false,notes=false,tutor=false}={},localTitles,bookRefs){
  const records=new Map();
  if(cards)for(const [id,card] of cardsOf(study))records.set('card/'+id,card);
  if(!reading&&!notes&&!(tutor&&archive&&bookRefs))return records;
  const {manifest,pdfs}=await decodeArchive(archive);
  const {storage,books,references}=await index(manifest,pdfs);
  if(tutor&&bookRefs)for(const [fingerprint,entry] of books){
    if(entry)bookRefs.set(entry.id,fingerprint);
  }
  function put(prefix,row){
    const ref=references.get(row.documentId);
    if(!ref||!books.get(ref.fingerprint))return;
    const {documentId,bookId,source,revision,...data}=row;
    // A note gets its document title from the local edition. A bookmark
    // has a user-supplied title which is part of the bookmark itself.
    if(prefix==='note')delete data.title;
    records.set(prefix+'/'+row.id,{...ref,data});
  }
  if(notes)for(const n of manifest.notes)put('note',n);
  if(reading){
    for(const language of ['en','de','fr']){
      const words=parse(storage,'reader-known-v1:'+language,[]);
      if(words.length)records.set('known/'+language,[...words].sort());
    }
    for(const [fingerprint,entry] of books){
      if(!entry)continue;
      const {id,docs}=entry;
      // Local display names never become part of a remote record.
      localTitles?.set(fingerprint,docs.map(d=>d.title));
      const stored=parse(storage,key(id,'book-position'),{});
      const doc=docs.find(d=>d.id===stored.documentId)??docs.find(d=>d.id===manifest.library.active)??docs[0];
      const i=docs.indexOf(doc);
      const shelf=parse(storage,'reader-shelf-v1:'+id,null);
      const state=parse(storage,key(doc.id,'view'),{});
      const {wordOffset,caret,readingScroll,pdfScroll}=state;
      const view=JSON.parse(JSON.stringify({wordOffset,caret,readingScroll,pdfScroll}));
      if(shelf||stored.documentId||Object.keys(view).length)
        records.set('position/'+fingerprint,{i,fraction:stored.fraction??0,shelf,view});
      for(const row of parse(storage,key(id,'bookmarks'),[]))put('bookmark',row);
    }
    const last=references.get(manifest.library.active);
    if(last&&books.get(last.fingerprint))records.set('resume',last);
  }
  return records;
}

// Preview/write a NEW export. The caller must handle concurrent variants
// before applying it, as well as deciding which devices may receive notes.
export async function preview(study,archive,snapshot,{cards=false,reading=false,notes=false}={}){
  check(!snapshot.pending&&!snapshot.conflicts.length);
  const {manifest,pdfs}=await decodeArchive(archive);
  const {storage,books}=await index(manifest,pdfs);
  const local=cardsOf(study),unmatched=[],deletions=[];
  const annotations=new Map(manifest.notes.map(n=>[n.id,n]));
  for(const [name,value] of snapshot.records){
    const [type,id]=name.split('/');
    if(!['cards','reading','notes'].includes(group(name)))continue;
    if(type==='card'&&!cards||type==='note'&&!notes||!['card','note'].includes(type)&&!reading)continue;
    if(value===null){deletions.push(name);continue;}
    if(type==='card'){
      check(validCard(value)&&value.id===id);
      local.set(id,value);continue;
    }
    if(type==='known'){
      check(['fr','de','en'].includes(id)&&Array.isArray(value));
      const k='reader-known-v1:'+id;
      storage.set(k,JSON.stringify([...new Set([...parse(storage,k,[]),...value])].sort()));
      continue;
    }
    const book=books.get(type==='position'?id:value.fingerprint);
    if(!book||!Number.isInteger(value.i)||!book.docs[value.i]){unmatched.push(name);continue;}
    const doc=book.docs[value.i];
    switch(type){
      case 'resume':manifest.library.active=doc.id;break;
      case 'position':{
        if(doc.book)storage.set(key(book.id,'book-position'),JSON.stringify({documentId:doc.id,fraction:value.fraction}));
        if(value.shelf)storage.set('reader-shelf-v1:'+book.id,JSON.stringify(value.shelf));
        const field=key(doc.id,'view');
        storage.set(field,JSON.stringify({...parse(storage,field,{}),...value.view}));
        break;
      }
      case 'bookmark':{
        check(doc.book&&value.data.id===id);
        const field=key(book.id,'bookmarks'),rows=parse(storage,field,[]).filter(m=>m.id!==id);
        rows.push({...value.data,documentId:doc.id});
        storage.set(field,JSON.stringify(rows));break;
      }
      case 'note':{
        const n=value.data;
        check(n.id===id);
        if(n.quote&&book.text[value.i].slice(n.start,n.end)!==n.quote){unmatched.push(name);continue;}
        const item={...n,documentId:doc.id,title:doc.title};
        if(doc.book)item.bookId=doc.book.id;
        if(doc.source)item.source=doc.source;
        annotations.set(id,item);
        break;
      }
      default:throw Error('Unsupported object');
    }
  }
  manifest.notes=[...annotations.values()];manifest.storage=[...storage];
  const result={format:'platinum-study',version:1,createdAt:Date.now(),cards:[...local.values()]};
  return {study:result,reader:await encodeArchive(validateManifest(manifest),pdfs),unmatched,deletions};
}
