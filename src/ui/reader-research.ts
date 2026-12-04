import {anchorMatches,allNotes,readNotes,putNote,deleteNote,notesMarkdown,type ReaderNote} from './reader-research-store';
import type {ReaderDocument} from './reader-files';

export function attachResearch(page:HTMLElement, tools:HTMLElement, doc:()=>ReaderDocument, text:()=>string,
  search:(phrase:string)=>void, error:(message:string)=>void, library:()=>ReaderDocument[],navigate:(id:string)=>Promise<boolean>,original?:{selection:()=>{start:number;end:number;quote:string;documentId:string}|undefined;visible:()=>boolean;range:(start:number,end:number)=>Range|undefined;toText:()=>void;wait:()=>Promise<void>}){
  const button=(label:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:label});
  const bar=document.createElement('div');bar.className='reader-tools reader-research';
  const find=button('Найти выделение'), save=button('Сохранить цитату'), toggle=button('Заметки'), exportBtn=button('Markdown');
  const list=document.createElement('section');list.className='reader-notes';list.id='reader-notes';list.hidden=true;list.setAttribute('aria-label','Исследовательские заметки');
  const notesHead=document.createElement('div');notesHead.className='reader-notes-head reader-mobile-only';
  const notesTitle=document.createElement('strong');notesTitle.textContent='Заметки';
  const notesClose=button('Закрыть'), notesExport=button('Markdown');
  notesHead.append(notesTitle,notesExport,notesClose);
  const notesBody=document.createElement('div');notesBody.className='reader-notes-body';
  list.append(notesHead,notesBody);
  const setNotes=(open:boolean)=>{list.hidden=!open;toggle.setAttribute('aria-expanded',String(open));};
  notesClose.onclick=()=>{setNotes(false);toggle.focus({preventScroll:true});};
  notesExport.onclick=()=>exportBtn.click();
  toggle.setAttribute('aria-controls',list.id);
  const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
  bar.append(find,save,toggle,exportBtn);tools.append(bar,status);page.before(list);
  let notes:ReaderNote[]=[], serial=0;
  let selected:{start:number;end:number;quote:string;documentId:string}|undefined;
  const registry=(CSS as typeof CSS & {highlights?:Map<string,unknown>}).highlights;
  const HighlightClass=(window as Window & {Highlight?:new (...ranges:Range[])=>unknown}).Highlight;
  function selection(){
    if(original?.visible())return original.selection();
    if(page.hidden)return;
    const s=window.getSelection();
    if(!s||s.rangeCount!==1||s.isCollapsed)return;
    const r=s.getRangeAt(0);
    if(!page.contains(r.startContainer)||!page.contains(r.endContainer))return;
    const prefix=document.createRange();prefix.selectNodeContents(page);prefix.setEnd(r.startContainer,r.startOffset);
    const start=prefix.toString().length,quote=r.toString(),end=start+quote.length;
    if(quote.trim()&&text().slice(start,end)===quote)return {start,end,quote,documentId:doc().id};
  }
  function updateSelection(){selected=selection();find.disabled=save.disabled=!selected;}
  document.addEventListener('selectionchange',updateSelection);
  for(const b of [find,save])b.addEventListener('pointerdown',e=>e.preventDefault());
  function rangeFor(start:number,end:number){
    if(original?.visible())return original.range(start,end);
    const walker=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);let offset=0,a:Node|undefined,b:Node|undefined,ao=0,bo=0;
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      const len=n.textContent?.length??0;
      if(!a&&start>=offset&&start<offset+len){a=n;ao=start-offset;}
      if(end>offset&&end<=offset+len){b=n;bo=end-offset;break;}
      offset+=len;
    }
    if(!a||!b)return;
    const r=document.createRange();r.setStart(a,ao);r.setEnd(b,bo);return r;
  }
  function highlights(){
    registry?.delete('reader-citations');
    if(!registry||!HighlightClass||(page.hidden&&!original?.visible()))return;
    const ranges=notes.filter(n=>n.documentId===doc().id&&anchorMatches(text(),n)).map(n=>rangeFor(n.start,n.end)).filter((r):r is Range=>!!r);
    if(ranges.length)registry.set('reader-citations',new HighlightClass(...ranges));
  }
  function render(){
    notesBody.replaceChildren();toggle.textContent='Заметки ('+notes.length+')';
    if(!notes.length)notesBody.textContent='Выдели фрагмент текста и сохрани цитату.';
    const current=doc();
    const sectionMap=new Map(library().map(d=>[d.id,d]));
    for(const n of notes){
      const card=document.createElement('article'),quote=document.createElement('blockquote'),comment=document.createElement('p'),actions=document.createElement('div');
      quote.textContent=n.quote;comment.textContent=n.comment;
      const jump=button('К тексту'),edit=button('Комментарий'),remove=button('Удалить');
      const same=n.documentId===current.id,section=sectionMap.get(n.documentId);
      const anchored=same?anchorMatches(text(),n):!!section?.book;
      if(current.book){const info=document.createElement('small');info.textContent=section?.book?.chapter??n.chapter??n.title;card.append(info);}
      jump.disabled=!anchored||(Boolean(page.hidden)&&!original?.visible());
      if(!anchored){const info=document.createElement('small');info.textContent='Текст изменён: цитата сохранена, привязка требует проверки.';card.append(info);}
      jump.onclick=async()=>{
        if(n.documentId!==doc().id&&!await navigate(n.documentId)){error('Не удалось открыть раздел цитаты.');return;}
        if(original?.visible())await original.wait();
        let r=rangeFor(n.start,n.end);if(!r&&original?.visible()){original.toText();r=rangeFor(n.start,n.end);}
        if(!r||!anchorMatches(text(),n)){error('Привязка цитаты требует проверки.');return;}
        if(page.closest('[data-reader-mobile]'))setNotes(false);
        const el=r.startContainer.parentElement;el?.scrollIntoView({block:'center'});
        const s=window.getSelection();s?.removeAllRanges();s?.addRange(r);
      };
      edit.onclick=async()=>{const value=prompt('Комментарий',n.comment);if(value===null)return;
        try{await putNote({...n,comment:value,updated:new Date().toISOString()});await refresh();}catch{error('Не удалось сохранить комментарий.');}};
      remove.onclick=async()=>{if(!confirm('Удалить эту цитату?'))return;
        try{await deleteNote(n.id);await refresh();}catch{error('Не удалось удалить цитату.');}};
      actions.append(jump,edit,remove);card.append(quote,comment,actions);notesBody.append(card);
    }
    highlights();
  }
  async function refresh(){
    const id=++serial,current=doc();
    try{
      const positions=new Map(library().filter(d=>current.book&&d.book?.id===current.book.id).map(d=>[d.id,d.book!.number]));
      const next=current.book?(await allNotes()).filter(n=>positions.has(n.documentId)):await readNotes(current.id);
      if(id!==serial||doc().id!==current.id)return;
      notes=next.sort((a,b)=>(positions.get(a.documentId)??0)-(positions.get(b.documentId)??0)||a.start-b.start||a.created.localeCompare(b.created));render();status.textContent='';status.hidden=true;
    }catch{if(id===serial){status.textContent='Хранилище заметок недоступно.';status.hidden=false;}}
  }
  find.onclick=()=>{const s=selection()??selected;if(s&&s.documentId===doc().id&&text().slice(s.start,s.end)===s.quote)search(s.quote.trim());};
  save.onclick=async()=>{
    const s=selection()??selected;if(!s||s.documentId!==doc().id||text().slice(s.start,s.end)!==s.quote)return;
    const value=prompt('Комментарий к цитате (можно оставить пустым)','');if(value===null)return;
    const source=text(),now=new Date().toISOString(),book=doc().book;
    const n:ReaderNote={...s,id:crypto.randomUUID(),title:doc().title,author:doc().author,source:doc().source,language:page.lang,start:s.start,end:s.end,
      ...(book?{bookId:book.id,chapter:book.chapter,path:book.path,page:book.page,pageLabel:book.pageLabel,part:book.totalParts>1?book.part:undefined}:{}),
      before:source.slice(Math.max(0,s.start-32),s.start),after:source.slice(s.end,s.end+32),comment:value,created:now,updated:now};
    try{await putNote(n);await refresh();setNotes(true);}
    catch{error('Не удалось сохранить цитату.');}
  };
  toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{setNotes(Boolean(list.hidden));if(!list.hidden)void refresh();};
  list.addEventListener('keydown',event=>{if(event.key==='Escape'){setNotes(false);toggle.focus({preventScroll:true});}});
  exportBtn.onclick=async()=>{try{const url=URL.createObjectURL(new Blob([notesMarkdown(await allNotes())],{type:'text/markdown;charset=utf-8'}));
    Object.assign(document.createElement('a'),{href:url,download:'slovar-research.md'}).click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{error('Не удалось экспортировать заметки.');}};
  updateSelection();
  return {bar,closeNotes:()=>setNotes(false),refresh:()=>{selected=undefined;find.disabled=save.disabled=true;notes=[];render();void refresh();}};
}
