import type {PDFDocumentProxy} from 'pdfjs-dist';
import {label} from './reader-appearance';
import type {ReaderDocument} from './reader-files';
import {pdfPoint,selectionCoords,yellow,type PdfMark,type PdfViewport} from './reader-pdf-mark';
import {deleteNote,NoteConflict,pdfNote,putNote,type ReaderNote} from './reader-research-store';
import {saveOptions,savePdf} from './reader-pdf-save';
import './reader-pdf-markup.css';

type Page={
  id:string;text:string;sheet:HTMLElement;viewport:PdfViewport;blob:Blob;pdf:PDFDocumentProxy;
  selection:()=>{start:number;end:number;quote:string}|undefined;range:(start:number,end:number)=>Range|undefined;
};
export type MarkupHooks={doc:()=>ReaderDocument;language:()=>string;error:(message:string)=>void;reload:()=>Promise<void>};
const icons={
  highlight:'M4 13 14 3l7 7-10 10-7-7Zm2 2-4 5h6l1-2M3 22h18',
  underline:'M6 3v8a6 6 0 0 0 12 0V3M4 21h16',
  note:'M20 15V4H4v13h4v4l6-4h6zM8 9h8M8 13h5',
  undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  save:'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h9v8',
};
const svgNS='http://www.w3.org/2000/svg';
function button(title:string,icon?:keyof typeof icons){
  const el=document.createElement('button');el.className='chip';el.type='button';
  el.title=title;el.setAttribute('aria-label',title);
  if(icon){
    const svg=document.createElementNS(svgNS,'svg'),path=document.createElementNS(svgNS,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',icons[icon]);svg.append(path);el.append(svg);el.id='reader-pdf-'+icon;
  }
  // Keep the text selection. Cancelling pointerdown also suppresses taps in WebKit.
  el.onmousedown=e=>e.preventDefault();
  return el;
}
const conflict=()=>label('Заметка изменилась в другой вкладке. Проверьте её перед повторной правкой.','Note changed in another tab. Review it before editing again.');
const failed=()=>label('Не удалось сохранить пометку.','Could not save this annotation.');

export function attachMarkup(host:HTMLElement,hooks:MarkupHooks){
  const bar=document.createElement('div');bar.className='reader-pdf-markup';bar.hidden=true;
  bar.setAttribute('role','group');bar.setAttribute('aria-label',label('Пометки PDF','PDF annotations'));
  const highlight=button(label('Маркер','Highlight'),'highlight'),underline=button(label('Подчеркнуть','Underline'),'underline');
  const note=button(label('Комментарий к выделению или точке','Comment on selection or point'),'note');
  const undo=button(label('Отменить последнюю пометку','Undo last annotation'),'undo');
  const save=button(label('Сохранить PDF','Save PDF'),'save');save.append(save.title);
  const option=saveOptions();
  const palette=button(label('Цвет пометок','Annotation color'));palette.id='reader-pdf-palette';
  const swatches=document.createElement('div');swatches.className='reader-pdf-swatches';swatches.hidden=true;
  let color=yellow;
  for(const [hex,title] of [
    [yellow,label('Жёлтый','Yellow')],['#76df87',label('Зелёный','Green')],
    ['#56baff',label('Голубой','Blue')],['#ff809d',label('Розовый','Pink')],
  ]){
    const swatch=button(title);swatch.dataset.color=hex;swatch.style.setProperty('--swatch',hex);
    swatch.onclick=()=>{color=hex;updateColor();colors(false);};swatches.append(swatch);
  }
  function updateColor(){
    bar.style.setProperty('--ink',color);
    for(const el of swatches.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.color===color));
  }
  function colors(open:boolean){swatches.hidden=!open;palette.setAttribute('aria-expanded',String(open));}
  palette.onclick=()=>colors(Boolean(swatches.hidden));colors(false);updateColor();
  bar.append(highlight,underline,palette,note,undo,save,swatches);host.after(bar);

  const dialog=document.createElement('dialog');dialog.className='reader-pdf-comment reader-book-dialog';
  const input=document.createElement('textarea');input.rows=3;
  const title=document.createElement('label');title.textContent=label('Комментарий','Comment');title.append(input);
  const cancel=button(label('Отмена','Cancel')),apply=button(label('Готово','Done'));
  cancel.textContent=cancel.title;apply.textContent=apply.title;
  const message=document.createElement('p');message.setAttribute('role','status');
  dialog.append(title,message,cancel,apply);bar.after(dialog);
  cancel.onclick=()=>dialog.close();
  const history:{current:ReaderNote;previous?:ReaderNote}[]=[];
  function lastChange(id:string){
    for(let i=history.length-1;i>=0;i--)if(history[i].current.id===id)return history[i];
  }
  let page:Page|undefined,scope='',pointMode=false,saving=false,changing=false;
  const current=()=>page&&page.id===hooks.doc().id?page:undefined;
  const tools=()=>{
    const active=current(),selected=!!active?.selection();
    highlight.disabled=underline.disabled=!selected||changing;
    save.disabled=!active||saving||changing;
    note.disabled=!active||changing;
    undo.disabled=changing||!history.length;
  };
  const tip=document.createElement('span');tip.className='reader-pdf-tip';tip.setAttribute('role','status');tip.hidden=true;
  let tipTimer=0;bar.append(tip);
  function point(value:boolean){
    clearTimeout(tipTimer);
    tip.textContent=label('Нажмите на место заметки на странице','Tap a point on the page');
    pointMode=value;note.setAttribute('aria-pressed',String(value));tip.hidden=!value;
    page?.sheet.toggleAttribute('data-point',value);
  }
  const keyboard=(e:KeyboardEvent)=>{if(e.key==='Escape'){point(false);colors(false);}};
  const dismiss=(e:Event)=>{if(!bar.contains(e.target as Node))colors(false);};
  const lifetime=new AbortController(),{signal}=lifetime;
  document.addEventListener('selectionchange',tools,{signal});
  document.addEventListener('keydown',keyboard,{signal});
  document.addEventListener('pointerdown',dismiss,{signal});

  function mark(start:number,end:number,kind:PdfMark['kind']='Highlight'):PdfMark|undefined{
    const active=current(),range=active?.range(start,end);
    if(!range||!active)return;
    const coords=selectionCoords(active.sheet,active.viewport,range);
    if(coords)return {kind,color,coords};
  }
  async function commit(n:ReaderNote,previous?:ReaderNote){
    if(changing||n.documentId!==current()?.id)return;
    changing=true;tools();apply.disabled=true;
    try{
      await putNote(n,n.revision);
      if(scope===n.bookId){
        history.push({current:{...n,revision:(n.revision??0)+1},previous});
        if(history.length>100)history.shift();
      }
      if(n.documentId===current()?.id){dialog.close();getSelection()?.removeAllRanges();await hooks.reload();}
    }catch(e){
      const error=e instanceof NoteConflict?conflict():failed();
      if(dialog.open)message.textContent=error;else hooks.error(error);
      if(e instanceof NoteConflict)await hooks.reload();
    }finally{changing=false;apply.disabled=false;tools();}
  }
  function positionDialog(x:number,y:number){
    const w=dialog.offsetWidth,h=dialog.offsetHeight;
    dialog.style.left=Math.max(6,Math.min(innerWidth-w-6,x))+'px';
    dialog.style.top=Math.max(6,Math.min(innerHeight-h-6,y))+'px';
  }
  window.addEventListener('resize',()=>{
    if(dialog.open){
      const rect=dialog.getBoundingClientRect();
      positionDialog(rect.left,rect.top);
    }
  },{signal});
  function comment(n:ReaderNote,x:number,y:number){
    input.value=n.comment;message.textContent='';input.readOnly=!!n.pdf?.locked;
    apply.hidden=input.readOnly;
    apply.onclick=()=>{
      if(n.pdf?.kind==='Text'&&!input.value.trim()){input.focus();return;}
      if(n.revision&&input.value===n.comment){dialog.close();return;}
      void commit({...n,updated:new Date().toISOString(),comment:input.value},n.revision?n:undefined);
    };
    dialog.showModal();
    const h=dialog.offsetHeight;
    positionDialog(x,y+h+16<innerHeight?y+10:y-h-22);
    input.focus({preventScroll:true});
  }
  function annotate(kind:'Highlight'|'Underline',edit=false){
    colors(false);point(false);
    const active=current(),s=active?.selection();if(!active||!s)return;
    const pdf=mark(s.start,s.end,kind);
    if(!pdf){hooks.error(label('Не удалось определить координаты строк. Сохраните локальную цитату.','Could not locate these lines. Save a local quote instead.'));return;}
    const n=pdfNote(hooks.doc(),hooks.language(),active.text,s.start,s.quote,'',pdf);
    if(!edit){void commit(n);return;}
    const rect=active.range(s.start,s.end)!.getClientRects()[0];
    comment(n,rect.left,rect.bottom);
  }
  highlight.onclick=()=>annotate('Highlight');underline.onclick=()=>annotate('Underline');
  note.onclick=()=>{colors(false);if(current()?.selection())annotate('Highlight',true);else point(!pointMode);};
  undo.onclick=async()=>{
    const entry=history.pop();if(!entry)return;
    const {current:n,previous}=entry;
    changing=true;tools();
    try{
      if(!previous)await deleteNote(n);
      else{
        await putNote({...previous,updated:new Date().toISOString()},n.revision);
        const earlier=lastChange(n.id);
        if(earlier)earlier.current.revision=n.revision!+1;
      }
    }
    catch(e){hooks.error(e instanceof NoteConflict?conflict():failed());}
    finally{changing=false;tools();await hooks.reload();}
  };
  save.onclick=async()=>{
    const active=current(),book=hooks.doc().book;if(!active||!book||saving)return;
    colors(false);point(false);saving=true;tools();save.setAttribute('aria-busy','true');
    try{
      await savePdf(active.blob,active.pdf,book.id,book.sourceName??book.title,option.check.checked,()=>current()?.blob===active.blob,()=>{
        tip.textContent=label('Встроенный просмотрщик Chromium может скрывать кириллицу в комментариях. В PDF текст сохранён.','The Chromium PDF viewer may hide Cyrillic in comments. The PDF retains the text.');
        tip.hidden=false;tipTimer=window.setTimeout(()=>{tip.hidden=true;},9000);
      });
    }
    catch(e){
      if((e as Error).name!=='AbortError'&&current()?.blob===active.blob)hooks.error((e as Error).message+
        label(' Оригинал и локальные заметки сохранены.',' Your original and local notes are intact.'));
    }finally{saving=false;tools();save.removeAttribute('aria-busy');}
  };
  function show(next:Page){
    const id=hooks.doc().book?.id;
    if(!id||next.id!==hooks.doc().id)return;
    if(id!==scope){scope=id;history.length=0;option.check.checked=false;}
    page=next;bar.hidden=false;point(false);tools();
    next.sheet.addEventListener('click',event=>{
      if(!pointMode||next!==current())return;
      event.stopPropagation();event.preventDefault();point(false);
      const {clientX:x,clientY:y}=event,coords=pdfPoint(next.sheet,next.viewport,x,y);
      const n=pdfNote(hooks.doc(),hooks.language(),next.text,0,'','',{kind:'Text',color,coords});
      comment(n,x,y);
    },true);
  }
  function clear(){colors(false);point(false);dialog.close();page=undefined;bar.hidden=true;}
  // Re-rendering tears down the current page. Defer it until the note has
  // been committed or cancelled so its draft and original coordinates survive.
  function deferResize(resize:()=>void){
    if(!dialog.open)return false;
    dialog.addEventListener('close',resize,{once:true,signal});
    return true;
  }
  function render(notes:ReaderNote[]){
    const active=current();if(!active)return;
    active.sheet.querySelector('.reader-pdf-marks')?.remove();
    const overlay=document.createElement('div');overlay.className='reader-pdf-marks';
    const {viewport}=active;
    const svg=document.createElementNS(svgNS,'svg');
    svg.setAttribute('viewBox','0 0 '+viewport.width+' '+viewport.height);overlay.append(svg);
    // Keep an isolated pin at its exact coordinates. A small spatial grid
    // limits collision checks to adjacent cells even on a page full of notes.
    const pins=new Map<string,{x:number;y:number}>();
    function placePin(x:number,y:number){
      const step=25;
      x=Math.max(12,Math.min(x,viewport.width-12));
      y=Math.max(12,Math.min(y,viewport.height-12));
      for(const dy of [0,1,-1,2,-2])for(const dx of [0,1,-1,2,-2,3,-3]){
        const left=x+dx*step,top=y+dy*step;
        if(left<12||left>viewport.width-12||top<12||top>viewport.height-12)continue;
        const col=Math.floor(left/step),row=Math.floor(top/step);
        let occupied=false;
        for(let i=col-1;i<=col+1;i++)for(let j=row-1;j<=row+1;j++){
          const pin=pins.get(i+','+j);
          if(pin&&Math.abs(pin.x-left)<step&&Math.abs(pin.y-top)<step)occupied=true;
        }
        if(!occupied){
          pins.set(col+','+row,{x:left,y:top});
          return [left,top];
        }
      }
      return [x,y];
    }
    for(const n of notes){
      if(!n.pdf||n.documentId!==active.id)continue;
      const {coords,kind,color,ref}=n.pdf;
      const position=(i:number)=>viewport.convertToViewportPoint(coords[i],coords[i+1]);
      // Imported markup is already painted into the PDF.js canvas.
      if(!ref&&kind!=='Text'){
        const path=document.createElementNS(svgNS,'path');
        let d='';
        for(let i=0;i<coords.length;i+=8){
          const p=(j:number)=>position(i+j).join(' ');
          d+=kind==='Highlight'?'M'+p(0)+'L'+p(2)+'L'+p(6)+'L'+p(4)+'Z':'M'+p(4)+'L'+p(6);
        }
        path.dataset.mark=kind;path.setAttribute('d',d);path.setAttribute(kind==='Highlight'?'fill':'stroke',color);
        svg.append(path);
      }
      const [x,y]=position(kind==='Text'?0:2);
      const pin=button(n.comment||label('Добавить комментарий','Add a comment'));
      pin.className='reader-pdf-pin';pin.id='reader-pdf-pin-'+n.id;pin.textContent=kind==='Text'?'✎':n.comment?'…':'+';
      // Space the controls, never the underlying annotations in the PDF.
      const [px,py]=placePin(kind==='Text'?x:x+10,kind==='Text'?y:y-5);
      pin.style.setProperty('--pin',color);pin.style.left=px+'px';pin.style.top=py+'px';
      pin.dataset.kind=kind;pin.onclick=()=>{const r=pin.getBoundingClientRect();comment(n,r.left,r.bottom);};
      overlay.append(pin);
      const last=lastChange(n.id);
      if(last&&n.revision!==last.current.revision){
        for(let i=history.length-1;i>=0;i--)if(history[i].current.id===n.id)history.splice(i,1);
      }
    }
    active.sheet.append(overlay);tools();
  }
  function close(){clear();lifetime.abort();bar.remove();dialog.remove();option.option.remove();}
  return {show,clear,close,render,mark,deferResize};
}
