import type {Paper} from './reader-appearance';
import {pdfPaper} from './reader-pdf-paper';
import {tr} from './locale';
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { openPdf, pdfText } from './reader-pdf';
import { splitBookText } from './reader-epub';
import type { ReaderBookRef } from './reader-files';

type Selection={start:number;end:number;quote:string;documentId:string};
const token=/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘ʼ\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
export function createPdfOriginal(host:HTMLElement,lookup:(word:string)=>void,changed:()=>void){
  let pdf:PDFDocumentProxy|undefined, sourceId='',serial=0,renderTask:RenderTask|undefined,layer:TextLayer|undefined;
  let paper:Paper|undefined, paint:ReturnType<typeof pdfPaper>|undefined;
  let selectionFor:()=>Selection|undefined=()=>undefined;
  let rangeFor:(a:number,b:number)=>Range|undefined=()=>undefined;
  let clickTimer=0;
  let visibleOffset=()=>0;
  let surface:HTMLElement|undefined;
  const clear=()=>{serial++;paint=undefined;clearTimeout(clickTimer);renderTask?.cancel();layer?.cancel();renderTask=undefined;layer=undefined;selectionFor=()=>undefined;rangeFor=()=>undefined;visibleOffset=()=>0;host.replaceChildren();surface=undefined;};
  async function close(){clear();const old=pdf;pdf=undefined;sourceId='';await old?.loadingTask.destroy().catch(()=>{});}
  async function show(blob:Blob,book:ReaderBookRef,id:string,text:string,zoom:number){
    clear();const request=serial;
    const status=document.createElement('p');status.className='reader-pdf-status';status.textContent=tr('Открытие страницы PDF…');host.append(status);
    try{
      if(sourceId!==book.id||!pdf){
        const old=pdf;pdf=undefined;sourceId='';await old?.loadingTask.destroy().catch(()=>{});
        const loaded=await openPdf(blob,true);
        if(request!==serial){await loaded.loadingTask.destroy();return;}
        pdf=loaded;sourceId=book.id;
      }
      const page=await pdf.getPage(book.page!);
      if(request!==serial)return;
      const base=page.getViewport({scale:1});
      const scale=Math.min(4,Math.max(.15,(host.clientWidth-18)/base.width*zoom));
      const viewport=page.getViewport({scale});
      const sheet=document.createElement('div');sheet.className='reader-pdf-sheet';surface=sheet;
      sheet.style.width=viewport.width+'px';sheet.style.height=viewport.height+'px';
      sheet.style.setProperty('--scale-factor',String(scale));
      sheet.style.setProperty('--total-scale-factor',String(scale*page.userUnit));
      sheet.style.setProperty('--user-unit',String(page.userUnit));
      sheet.style.setProperty('--scale-round-x','1px');sheet.style.setProperty('--scale-round-y','1px');
      const canvas=document.createElement('canvas'),textLayer=document.createElement('div');
      canvas.style.visibility='hidden';textLayer.className='textLayer';sheet.append(canvas,textLayer);
      const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(10000000/(viewport.width*viewport.height)));
      canvas.width=Math.max(1,Math.floor(viewport.width*ratio));canvas.height=Math.max(1,Math.floor(viewport.height*ratio));
      canvas.style.width='100%';canvas.style.height='100%';canvas.setAttribute('aria-label',book.chapter);
      host.replaceChildren(sheet,status);
      const content=await page.getTextContent({includeMarkedContent:false});
      if(request!==serial)return;
      const task=page.render({canvas,viewport,recordImages:true,transform:[ratio,0,0,ratio,0,0],background:'white'});
      renderTask=task;
      const tl=new TextLayer({container:textLayer,textContentSource:content,viewport});layer=tl;
      await Promise.all([task.promise,tl.render()]);
      if(request!==serial)return;
      renderTask=undefined;layer=undefined;
      paint=pdfPaper(canvas,page.imageCoordinates);
      if(paper)paint(paper);
      canvas.style.visibility='';
      const mapped=pdfText(content),chunks=splitBookText(mapped.text);
      const partStart=chunks.slice(0,book.part-1).reduce((n,s)=>n+s.length,0);
      const valid=(chunks[book.part-1]??'')===text;
      const divs=tl.textDivs,strings=tl.textContentItemsStr;
      const items=mapped.items;
      const aligned=divs.length===items.length&&strings.every((s,i)=>s===items[i].str);
      const indexes=new Map<Node,number>();
      if(aligned)divs.forEach((div,i)=>{indexes.set(div,i);div.dataset.pdfItem=String(i);});
      const position=(node:Node,offset:number)=>{
        const el=node.nodeType===Node.ELEMENT_NODE?node as HTMLElement:node.parentElement;
        const div=el?.closest<HTMLElement>('[data-pdf-item]');
        const idx=div?indexes.get(div):undefined;
        if(!div||idx===undefined)return undefined;
        const r=document.createRange();r.selectNodeContents(div);r.setEnd(node,offset);
        const length=r.toString().length;
        if(length>items[idx].str.length)return undefined;
        return items[idx].offsets[length];
      };
      selectionFor=()=>{
        if(!valid||!aligned||host.hidden)return;
        const s=getSelection();if(!s||s.rangeCount!==1||s.isCollapsed)return;
        const r=s.getRangeAt(0);if(!textLayer.contains(r.startContainer)||!textLayer.contains(r.endContainer))return;
        const a=position(r.startContainer,r.startOffset),b=position(r.endContainer,r.endOffset);
        if(a===undefined||b===undefined||a<partStart||b>partStart+text.length||b<=a)return;
        const start=a-partStart,end=b-partStart,quote=text.slice(start,end);
        if(quote.trim())return {start,end,quote,documentId:id};
      };
      rangeFor=(a,b)=>{
        if(!valid||!aligned)return;
        const start=a+partStart,end=b+partStart;
        let first:Node|undefined,last:Node|undefined,fo=0,lo=0;
        for(let i=0;i<items.length;i++){
          const node=divs[i].firstChild;if(!node||node.nodeType!==3)continue;
          const offsets=items[i].offsets;
          for(let j=0;j<offsets.length;j++){
            if(!first&&offsets[j]===start&&j<items[i].str.length){first=node;fo=j;}
            if(first&&offsets[j]===end){last=node;lo=j;break;}
          }
          if(last)break;
        }
        if(!first||!last)return;
        const r=document.createRange();r.setStart(first,fo);r.setEnd(last,lo);return r;
      };
      visibleOffset=()=>{
        if(!valid||!aligned)return 0;
        const bounds=host.getBoundingClientRect();
        for(let i=0;i<items.length;i++){
          const r=divs[i].getBoundingClientRect(),at=items[i].offsets[0]-partStart;
          if(at>=0&&at<text.length&&r.height>0&&r.bottom>bounds.top+5&&r.top<bounds.bottom)return at;
        }
        return 0;
      };
      textLayer.onclick=e=>{
        clearTimeout(clickTimer);
        if(e.detail>1||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||getSelection()?.toString())return;
        const target=(e.target as Element).closest<HTMLElement>('[data-pdf-item]');if(!target)return;
        const doc=document as Document & {caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null};
        const caret=doc.caretPositionFromPoint?.(e.clientX,e.clientY);
        const fallback=!caret?document.caretRangeFromPoint?.(e.clientX,e.clientY):null;
        const at=caret&&target.contains(caret.offsetNode)?position(caret.offsetNode,caret.offset):fallback&&target.contains(fallback.startContainer)?position(fallback.startContainer,fallback.startOffset):undefined;
        if(at===undefined)return;
        for(const word of mapped.text.matchAll(token)){
          if(word.index>at)return;
          if(at>=word.index+word[0].length)continue;
          const show=()=>{if(request===serial&&!getSelection()?.toString())lookup(word[0]);};
          if((e as PointerEvent).pointerType==='touch')show();
          else clickTimer=window.setTimeout(show,350);
          break;
        }
      };
      textLayer.ondblclick=()=>clearTimeout(clickTimer);
      status.textContent=!mapped.text?tr('На странице нет текстового слоя.'):!valid||!aligned?tr('Текстовый слой не удалось точно сопоставить с сохранённым текстом. Цитаты доступны в текстовом режиме.'):'';
      status.hidden=!status.textContent;
      page.cleanup();changed();
    }catch(e){if(request===serial){status.textContent=tr('Не удалось показать PDF: ')+(e instanceof Error?e.message:String(e));host.replaceChildren(status);changed();}}
  }
  return {show,close,clear,setPaper(value:Paper){paper=value;paint?.(value);},selection:()=>selectionFor(),range:(a:number,b:number)=>rangeFor(a,b),ready:()=>!!surface&&!!host.querySelector('canvas'),visible:()=>!host.hidden,visibleOffset:()=>visibleOffset()};
}
