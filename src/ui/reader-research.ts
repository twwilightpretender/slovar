import {requestText} from './request-text';
import {tr} from './locale';
import {attachGrammar} from './reader-grammar';
import {NoteConflict,anchorMatches,allNotes,readNotes,putNote,deleteNote,notesMarkdown,type ReaderNote} from './reader-research-store';
import type {ReaderDocument} from './reader-files';
import {readingActions,type MakeReadingCard,type ReviewFragment} from './reading-actions';
import {readingContext} from '../core/reading-card';
import {label} from './reader-appearance';
import type {attachMarkup} from './reader-pdf-markup';

export function attachResearch(page:HTMLElement, tools:HTMLElement, doc:()=>ReaderDocument, text:()=>string,
  search:(phrase:string)=>void, error:(message:string)=>void, library:()=>ReaderDocument[],navigate:(id:string)=>Promise<boolean>,original?:{selection:()=>{start:number;end:number;quote:string;documentId:string}|undefined;visible:()=>boolean;range:(start:number,end:number)=>Range|undefined;wait:()=>Promise<void>},
  createCard?:MakeReadingCard,review?:ReviewFragment,markup?:()=>ReturnType<typeof attachMarkup>|undefined){
  const button=(label:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:label});
  const bar=document.createElement('div');bar.className='reader-tools reader-research';
  const find=button(tr('Найти выделение')), save=button(tr('Сохранить цитату')), toggle=button(tr('Заметки')), exportBtn=button('Markdown');
  const list=document.createElement('section');list.className='reader-notes';list.id='reader-notes';list.hidden=true;list.setAttribute('aria-label',tr('Исследовательские заметки'));
  const notesHead=document.createElement('div');notesHead.className='reader-notes-head';
  const notesTitle=document.createElement('strong');notesTitle.textContent=tr('Заметки');
  const notesClose=button(tr('Закрыть'));exportBtn.textContent=tr('Экспорт Markdown');
  notesHead.append(notesTitle,exportBtn,notesClose);
  if(import.meta.env.MODE==='desktop'){
    const vault=button('Obsidian');vault.id='reader-obsidian';
    vault.onclick=()=>window.dispatchEvent(new Event('platinum-obsidian'));
    exportBtn.after(vault);
  }
  const notesBody=document.createElement('div');notesBody.className='reader-notes-body';
  const filter=document.createElement('input');filter.type='search';filter.className='reader-note-filter';
  filter.placeholder=tr('Поиск по цитатам и комментариям');filter.setAttribute('aria-label',filter.placeholder);
  const matches=document.createElement('span');matches.className='reader-note-count';matches.setAttribute('role','status');
  list.append(notesHead,filter,matches,notesBody);
  exportBtn.textContent=tr('Все заметки · Markdown');
  filter.oninput=()=>render();
  let filterScope='';
  const setNotes=(open:boolean)=>{list.hidden=!open;toggle.setAttribute('aria-expanded',String(open));};
  notesClose.onclick=()=>{setNotes(false);toggle.focus({preventScroll:true});};
  toggle.setAttribute('aria-controls',list.id);
  const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
  const study=button(label('В карточку','Make card'));
  study.id='reader-make-card';
  bar.append(find,save);
  if(createCard)bar.append(study);
  if(createCard&&review)bar.append(readingActions(doc,library,text,page,()=>selection()??selected,createCard,review));
  bar.append(toggle);tools.append(bar,status);page.before(list);
  // Keep failed edits in this session, including drafts for notes deleted elsewhere.
  const drafts=new Map<string,string>();
  const recovery=document.createElement('section');recovery.className='reader-note-recovery';list.append(recovery);
  function renderDrafts(){
    recovery.replaceChildren();
    for(const [id,value] of drafts){
      const label=document.createElement('label');label.textContent=tr('Несохранённый комментарий (скопируйте или повторите правку обновлённой заметки):');
      const input=document.createElement('textarea');input.value=value;input.oninput=()=>drafts.set(id,input.value);
      const dismiss=button(tr('Убрать черновик'));dismiss.onclick=()=>{drafts.delete(id);renderDrafts();};
      label.append(input);recovery.append(label,dismiss);
    }
  }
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
  const grammar=attachGrammar(page,bar,doc,text,()=>selection()??selected,original,createCard);
  function updateSelection(){selected=selection();grammar.caption(!!selected);study.disabled=find.disabled=save.disabled=!selected;}
  document.addEventListener('selectionchange',updateSelection);
  for(const b of [find,save,study])b.addEventListener('pointerdown',e=>e.preventDefault());
  function draft(s:NonNullable<typeof selected>,note?:ReaderNote){
    if(!createCard)return;
    const section=library().find(d=>d.id===s.documentId);
    if(!section)return;
    if(!note&&(s.documentId!==doc().id||text().slice(s.start,s.end)!==s.quote))return;
    const quote=s.quote.trim(),start=s.start+s.quote.length-s.quote.trimStart().length;
    if(!quote)return;
    if(quote.length>256){
      error(label('Для карточки выделите фрагмент до 256 символов.','Select up to 256 characters for a card.'));
      return;
    }
    const live=s.documentId===doc().id&&text().slice(s.start,s.end)===s.quote;
    const source=live?text():(note?.before??'')+s.quote+(note?.after??'');
    const offset=live?start:(note?.before.length??0)+start-s.start;
    createCard({
      title:section.book?.title??section.title,language:note?.language||page.lang,documentId:s.documentId,
      quote,start,answer:note?.comment,...readingContext(source,offset,offset+quote.length),
    });
  }
  study.onclick=()=>{const s=selection()??selected;if(s)draft(s);};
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
  // Selecting a passage expands the mobile toolbar. Measure the viewport
  // with these controls visible so the last line remains above the toolbar.
  function showPassage(r:Range,select=true){
    if(select){
      const s=window.getSelection();
      s?.removeAllRanges();s?.addRange(r);
      updateSelection();
    }
    const host=original?.visible()?document.getElementById('reader-pdf-original'):page;
    if(!host)return;
    const rect=r.getClientRects()[0]??r.getBoundingClientRect();
    const bounds=host.getBoundingClientRect();
    host.scrollTop+=rect.top-bounds.top-host.clientHeight/3;
    if(rect.left<bounds.left||rect.right>bounds.right){
      host.scrollLeft+=rect.left-bounds.left-Math.max(8,(host.clientWidth-rect.width)/2);
    }
  }
  function highlights(){
    registry?.delete('reader-citations');
    markup?.()?.render(notes);
    if(!registry||!HighlightClass||(page.hidden&&!original?.visible()))return;
    const ranges=notes.filter(n=>n.documentId===doc().id&&!(n.pdf&&original?.visible())&&anchorMatches(text(),n)).map(n=>rangeFor(n.start,n.end)).filter((r):r is Range=>!!r);
    if(ranges.length)registry.set('reader-citations',new HighlightClass(...ranges));
  }
  function render(){
    renderDrafts();notesBody.replaceChildren();const count=document.createElement('span');count.className='pd-value';count.textContent=String(notes.length);
    toggle.replaceChildren(tr('Заметки ('),count,')');
    if(!notes.length){const hint=document.createElement('span');hint.className='pd-ui-label';hint.textContent=tr('Выдели фрагмент текста и сохрани цитату.');notesBody.append(hint);}
    const current=doc();
    const scope=current.book?.id??current.id;
    if(scope!==filterScope){filter.value='';filterScope=scope;}
    const key=(value:string)=>value.normalize('NFC').toLowerCase();
    const query=key(filter.value.trim());
    const visible=query?notes.filter(n=>key([n.quote,n.comment,n.chapter].join(' ')).includes(query)):notes;
    filter.hidden=!notes.length&&!query;
    matches.textContent=query?visible.length+' / '+notes.length:'';
    const sectionMap=new Map(library().map(d=>[d.id,d]));
    for(const n of visible){
      const card=document.createElement('article'),quote=document.createElement('blockquote'),comment=document.createElement('p'),actions=document.createElement('div');
      quote.textContent=n.quote;comment.textContent=n.comment;
      const jump=button(tr('К тексту')),edit=button(tr('Комментарий')),remove=button(tr('Удалить'));
      const same=n.documentId===current.id,section=sectionMap.get(n.documentId);
      const location=!!n.pdf&&original?.visible();
      const anchored=location||(same?anchorMatches(text(),n):!!section?.book);
      if(n.pdf){
        const info=document.createElement('small');
        const kinds={Highlight:label('Маркер','Highlight'),Underline:label('Подчёркивание','Underline'),Text:label('Заметка на полях','Point note')};
        info.textContent=kinds[n.pdf.kind]+(n.pdf.ref?label(' · из PDF',' · from PDF'):'');
        if(n.pdf.unmatched)info.textContent+=label(' · проверьте цитату',' · check quoted text');
        if(n.pdf.locked)info.textContent+=label(' · только чтение',' · read only');
        quote.style.borderColor=n.pdf.color;card.append(info);edit.disabled=!!n.pdf.locked;
        if(location)jump.textContent=label('К пометке','Show annotation');
      }else if(current.book?.format==='pdf'){
        const info=document.createElement('small');
        info.textContent=label('Локальная цитата без координат PDF. Проверьте привязку.','Local quote without PDF coordinates. Check its location.');
        card.append(info);
      }
      if(current.book){const info=document.createElement('small');info.textContent=section?.book?.chapter??n.chapter??n.title;card.append(info);}
      jump.disabled=!anchored||(Boolean(page.hidden)&&!original?.visible());
      if(!anchored){const info=document.createElement('small');info.textContent=n.pdf?label('Откройте оригинал PDF, чтобы увидеть пометку.','Open the original PDF to see the annotation.'):tr('Текст изменён: цитата сохранена, привязка требует проверки.');card.append(info);}
      jump.onclick=async()=>{
        if(n.documentId!==doc().id&&!await navigate(n.documentId)){error(tr('Не удалось открыть раздел цитаты.'));return;}
        if(original?.visible())await original.wait();
        if(n.pdf&&original?.visible()){
          await refresh();
          const pin=document.getElementById('reader-pdf-pin-'+n.id);
          if(pin){setNotes(false);pin.scrollIntoView({block:'center',inline:'center'});pin.focus({preventScroll:true});return;}
        }
        const r=rangeFor(n.start,n.end);
        if(!r||!anchorMatches(text(),n)){error(original?.visible()?tr('Страница цитаты открыта. Подсветка недоступна в оригинале; при необходимости выберите «Текст».'):tr('Привязка цитаты требует проверки.'));return;}
        if(page.closest('[data-reader-mobile]'))setNotes(false);
        showPassage(r);
      };
      edit.onclick=async()=>{const value=await requestText(tr('Комментарий'),drafts.get(n.id)??n.comment,true);if(value===null)return;
        try{await putNote({...n,comment:value,updated:new Date().toISOString()},n.revision??0);drafts.delete(n.id);await refresh();}catch(e){drafts.set(n.id,value);await refresh();renderDrafts();setNotes(true);if(e instanceof NoteConflict){error(tr('Заметка изменена или удалена в другой вкладке. Список обновлён; несохранённый комментарий оставлен ниже.'));return;}error(tr('Не удалось сохранить комментарий.'));}};
      remove.onclick=async()=>{if(!confirm(tr('Удалить эту цитату?')))return;
        try{await deleteNote(n);await refresh();}catch(e){if(e instanceof NoteConflict){await refresh();error(tr('Заметка изменена или удалена в другой вкладке. Проверьте обновлённую заметку перед удалением.'));return;}error(tr('Не удалось удалить цитату.'));}};
      actions.append(jump,edit);
      if(!n.pdf&&same&&anchored&&original?.visible()){
        const bind=button(label('Привязать к PDF','Attach to PDF'));
        bind.onclick=async()=>{
          const pdf=markup?.()?.mark(n.start,n.end);
          if(!pdf||!anchorMatches(text(),n)){error(tr('Привязка цитаты требует проверки.'));return;}
          try{await putNote({...n,pdf,updated:new Date().toISOString()},n.revision??0);await refresh();}
          catch{await refresh();error(tr('Не удалось сохранить цитату.'));}
        };
        actions.append(bind);
      }
      if(createCard&&n.quote){
        const make=button(label('В карточку','Make card'));make.className+=' reader-note-card';
        make.onclick=()=>draft(n,n);actions.append(make);
      }
      if(!n.pdf?.ref)actions.append(remove);
      card.append(quote,comment,actions);notesBody.append(card);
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
    }catch{if(id===serial){status.textContent=tr('Хранилище заметок недоступно.');status.hidden=false;}}
  }
  find.onclick=()=>{const s=selection()??selected;if(s&&s.documentId===doc().id&&text().slice(s.start,s.end)===s.quote)search(s.quote.trim());};
  save.onclick=async()=>{
    const s=selection()??selected;if(!s||s.documentId!==doc().id||text().slice(s.start,s.end)!==s.quote)return;
    const value=await requestText(tr('Комментарий к цитате (можно оставить пустым)'),'',true);
    if(value===null||s.documentId!==doc().id||text().slice(s.start,s.end)!==s.quote)return;
    const source=text(),now=new Date().toISOString(),book=doc().book;
    const n:ReaderNote={...s,id:crypto.randomUUID(),title:doc().title,author:doc().author,source:doc().source,language:page.lang,start:s.start,end:s.end,
      ...(book?{bookId:book.id,chapter:book.chapter,path:book.path,page:book.page,pageLabel:book.pageLabel,part:book.totalParts>1?book.part:undefined}:{}),
      before:source.slice(Math.max(0,s.start-32),s.start),after:source.slice(s.end,s.end+32),comment:value,created:now,updated:now};
    const pdf=original?.visible()?markup?.()?.mark(s.start,s.end):undefined;
    if(pdf)n.pdf=pdf;
    try{await putNote(n);filter.value='';await refresh();setNotes(true);}
    catch{error(tr('Не удалось сохранить цитату.'));}
  };
  toggle.setAttribute('aria-expanded','false');
  toggle.onclick=()=>{setNotes(Boolean(list.hidden));if(!list.hidden)void refresh();};
  list.addEventListener('keydown',event=>{if(event.key==='Escape'){setNotes(false);toggle.focus({preventScroll:true});}});
  exportBtn.onclick=async()=>{try{const url=URL.createObjectURL(new Blob([notesMarkdown(await allNotes())],{type:'text/markdown;charset=utf-8'}));
    Object.assign(document.createElement('a'),{href:url,download:'slovar-research.md'}).click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch{error(tr('Не удалось экспортировать заметки.'));}};
  updateSelection();
  return {bar,grammar,showPassage,reload:refresh,closeNotes:()=>setNotes(false),refresh:()=>{grammar.reset();selected=undefined;study.disabled=find.disabled=save.disabled=true;notes=[];render();void refresh();}};
}
