import type {LexicalGroup,RowKind} from './thesaurus-format';
export type EnglishLocalStyle='mw-synonyms'|'activator'|'oxford-collocations'|'bbi'|'en-ru-combinatory';
export function englishLocalStyle(id:string):EnglishLocalStyle|undefined{
 const name=id.normalize('NFC').split(/[\\/]/).at(-1)?.toLowerCase()||'';
 if(name==="merriam-webster's new dictionary of synonyms.mdx")return 'mw-synonyms';
 if(name==='longman activator 2th edition.mdx')return 'activator';
 if(name==='oxford collocations.mdx')return 'oxford-collocations';
 if(name==='the bbi combinatory dictionary of english.mdx')return 'bbi';
 if(/^eng-rus_combinatory_x5\.dsl(?:\.dz)?$/.test(name))return 'en-ru-combinatory';
}
export function englishUsageStyle(id:string){
 const s=englishLocalStyle(id);return s==='bbi'||s==='oxford-collocations'||s==='en-ru-combinatory';
}
// Strict source-specific markup, inert text only. Keep source order and wording.
// No inferred semantic labels for editorial notes, links or examples.
export function structureEnglishLocal(html:string,style:EnglishLocalStyle):LexicalGroup[]{
 const t=document.createElement('template');t.innerHTML=html;const doc=t.content;
 doc.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,noscript,svg,audio,video,img').forEach(e=>e.remove());
 doc.querySelectorAll('br').forEach(e=>e.replaceWith(document.createTextNode('\n')));
 const groups:LexicalGroup[]=[];let current:LexicalGroup={rows:[]};
 const flush=()=>{if(current.rows.length)groups.push(current);current={rows:[]};};
 const add=(kind:RowKind,text:string)=>{const s=text.replace(/\u00a0/g,' ').trim();if(s)current.rows.push({kind,text:s});};
 const row=(n:Node,kind:RowKind)=>add(kind,n.textContent||'');
 if(style==='oxford-collocations'){
  for(const n of doc.childNodes){
   if(!(n instanceof HTMLElement)){row(n,'text');continue;}
   if(n.matches('.ocd_m1,.ocd_seg,.ocd_m2,.ocd_m2_1')){flush();row(n,'heading');}
   else if(n.matches('.ocd_m3s')){
    const coll=n.querySelector('.ocd_m3');if(!coll){row(n,'text');continue;}
    row(coll,'collocation');
    const examples=[...n.querySelectorAll('.ocd_m4')];
    for(const e of examples)row(e,'example');
    // Preserve unrecognized structure using original article below.
   }else row(n,'text');
  }
 }else if(style==='bbi'){
  const entry=doc.querySelector('entry');if(!entry)return [];
  for(const n of entry.childNodes){
   if(!(n instanceof HTMLElement)){row(n,'text');continue;}
   if(n.matches('.header,.sense')){flush();row(n,'heading');}
   else if(n.matches('.item'))row(n,'pattern');
   else row(n,'text');
  }
 }else if(style==='en-ru-combinatory'){
  for(const n of doc.childNodes){
   if(!(n instanceof HTMLElement)){row(n,'text');continue;}
   if(n.matches('.m1')){flush();row(n,'heading');}
   else if(n.querySelector('.ex'))row(n,'example');
   else if(n.matches('.m2'))row(n,'collocation');
   else row(n,'text');
  }
 }else if(style==='mw-synonyms'){
  for(const n of doc.childNodes){
   if(!(n instanceof HTMLElement)){row(n,'text');continue;}
   if(n.matches('.hw')){flush();row(n,'heading');}
   else if(n.matches('.ct')){flush();row(n,'definition');}
   else if(n.matches('.eg'))row(n,'example');
   else row(n,'text');
  }
 }else if(style==='activator'){
  // Activator uses nested idx:iform wrappers, then source-defined DIV blocks.
  // #filepos links are not normal headwords; leave their labels as source text.
  function walk(parent:ParentNode){
   for(const n of parent.childNodes){
    if(!(n instanceof HTMLElement)){row(n,'text');continue;}
    if(n.tagName.toLowerCase()==='idx:iform'){walk(n);continue;}
    if(n.tagName==='TABLE')continue; // navigation/footer, retained in original
    if(n.tagName==='DIV'){
     if(n.querySelector('div')){walk(n);continue;}
     if(n.querySelector('b')&&!n.querySelector('i')){flush();row(n,'heading');}
     else row(n,'text');
    }else row(n,'text');
   }
  }
  walk(doc);
 }
 flush();return groups;
}
