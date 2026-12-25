import {AnnotationMode,PermissionFlag,type PDFDocumentProxy} from 'pdfjs-dist';
import {label} from './reader-appearance';
import type {ReaderLanguage} from '../linguistics/languages';
import type {ReaderBookRef} from './reader-files';
import './reader-ocr.css';

const models:[string,string,ReaderLanguage][]=[
  ['eng','English','en'],['rus','Русский','none'],['fra','Français','fr'],['deu','Deutsch','de'],
  ['rus+eng','Русский + English','none'],
];
const element=<T extends keyof HTMLElementTagNameMap>(tag:T,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(id:string,text:string)=>Object.assign(element('button',text),{id,type:'button',className:'chip'});

// Render an independent, white page without comments, coloured highlights or
// night-mode filters. Bound the scratch image regardless of PDF units or zoom.
async function image(pdf:PDFDocumentProxy,n:number,signal:AbortSignal){
  const page=await pdf.getPage(n);
  const canvas=element('canvas');
  try{
    signal.throwIfAborted();
    const {width,height}=page.getViewport({scale:1});
    const scale=Math.min(225/72,Math.sqrt(8_000_000/(width*height)),4800/Math.max(width,height));
    const viewport=page.getViewport({scale});
    canvas.width=Math.ceil(viewport.width);
    canvas.height=Math.ceil(viewport.height);
    const task=page.render({canvas,viewport,background:'white',annotationMode:AnnotationMode.DISABLE});
    const stop=()=>task.cancel();
    signal.addEventListener('abort',stop);
    try{await task.promise;}finally{signal.removeEventListener('abort',stop);}
    signal.throwIfAborted();
    return await new Promise<Blob>((resolve,reject)=>{
      canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Rasterization failed')),'image/png');
    });
  }finally{canvas.width=canvas.height=0;page.cleanup();}
}

async function recognize(pdf:PDFDocumentProxy,from:number,to:number,model:string,signal:AbortSignal,
    progress:(page:number,fraction:number)=>void){
  const worker=new Worker(new URL('./reader-ocr.worker.ts',import.meta.url),{type:'module'});
  const pages:string[]=[];
  try{
    for(let n=from;n<=to;n++){
      signal.throwIfAborted();
      progress(n,0);
      const blob=await image(pdf,n,signal);
      signal.throwIfAborted();
      let cleanup=()=>{};
      const text=await new Promise<string>((resolve,reject)=>{
        const error=()=>reject(Error('Recognition failed'));
        const cancel=()=>reject(signal.reason);
        const timer=window.setTimeout(error,180_000);
        signal.addEventListener('abort',cancel,{once:true});
        worker.onerror=worker.onmessageerror=error;
        worker.onmessage=({data})=>{
          if(data.type==='progress')progress(n,Math.min(1,Math.max(0,data.progress)));
          else if(data.type==='done')resolve(data.text);
          else error();
        };
        worker.postMessage({model,image:blob});
        // Clean up this page before reusing the worker for the next one.
        cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);};
      }).finally(()=>cleanup());
      pages.push(text.trim());
    }
    return pages.join('\n\n').trim();
  }finally{worker.terminate();}
}

interface Input {
  pdf:PDFDocumentProxy;
  book:ReaderBookRef;
  language:ReaderLanguage;
  create:(title:string,text:string,language:ReaderLanguage)=>boolean;
}
export async function showOcr({pdf,book,language,create}:Input){
  const permissions=await pdf.getPermissions();
  if(permissions&&!permissions.has(PermissionFlag.COPY)){
    throw Error(label('Этот PDF запрещает копирование текста.','Copying text is restricted in this PDF.'));
  }
  const dialog=element('dialog');dialog.id='reader-ocr-dialog';
  const heading=element('h2',label('Распознать текст','Recognize text'));heading.id='reader-ocr-heading';
  dialog.setAttribute('aria-labelledby',heading.id);
  const doc=element('p',book.title+' · '+pdf.numPages+label(' стр.',' pages'));
  const close=button('reader-ocr-close','×');
  close.setAttribute('aria-label',label('Закрыть','Close'));
  const header=element('header');header.append(heading,close);
  const info=element('p',label('Распознавание работает на компьютере. Оригинал PDF и пометки сохранятся.',
    'Recognition runs on your computer. The PDF and annotations will stay intact.'));
  const fields=element('div');fields.className='ocr-fields';
  const dropdown=element('select');dropdown.id='reader-ocr-language';
  for(const [code,name] of models)dropdown.add(new Option(name,code));
  dropdown.value=models.find(([, ,lang])=>lang===language&&lang!=='none')?.[0]??'eng';
  const number=(id:string)=>Object.assign(element('input'),{
    id,type:'number',step:'1',min:'1',max:String(pdf.numPages),value:String(book.page),required:true
  });
  const first=number('reader-ocr-from'),last=number('reader-ocr-to');
  const field=(name:string,input:HTMLElement)=>{
    const l=element('label',name);l.append(input);fields.append(l);
  };
  field(label('Язык страницы','Page language'),dropdown);
  field(label('Со стр.','From'),first);
  field(label('По стр.','To'),last);
  const status=element('p');status.id='reader-ocr-status';status.setAttribute('role','status');
  const meter=element('progress');meter.hidden=true;
  const output=element('textarea');output.id='reader-ocr-result';output.hidden=true;
  output.setAttribute('aria-label',label('Распознанный текст','Recognized text'));
  const start=button('reader-ocr-start',label('Распознать','Recognize'));
  const save=button('reader-ocr-download',label('Скачать TXT','Download TXT'));
  const open=button('reader-ocr-open',label('Открыть текст во вкладке','Open text in a tab'));
  const stop=button('reader-ocr-stop',label('Остановить','Stop'));
  const actions=element('footer');actions.append(stop,start,save,open);
  stop.hidden=save.hidden=open.hidden=true;
  dialog.append(header,doc,info,fields,meter,status,output,actions);
  let job:AbortController|undefined;
  let title='',resultLanguage:ReaderLanguage='none',edited=false;
  const busy=(value:boolean)=>{
    meter.hidden=stop.hidden=!value;
    start.hidden=value;
    first.disabled=last.disabled=dropdown.disabled=value;
  };
  function dismiss(){
    if(edited&&!confirm(label('Закрыть без сохранения правок?','Discard your edits?')))return;
    dialog.close();
  }
  close.onclick=dismiss;
  dialog.oncancel=e=>{e.preventDefault();dismiss();};
  dialog.onclose=()=>{job?.abort();dialog.remove();};
  stop.onclick=()=>job?.abort();
  output.oninput=()=>{edited=true;open.disabled=save.disabled=!output.value.trim();};
  open.onclick=()=>{
    if(create(title,output.value,resultLanguage))dialog.close();
    else status.textContent=label('Не удалось добавить текст в читалку. Сохраните TXT, чтобы не потерять результат.',
      'Unable to add this document. Download the TXT file to keep your result.');
  };
  save.onclick=()=>{
    const url=URL.createObjectURL(new Blob([output.value],{type:'text/plain;charset=utf-8'}));
    Object.assign(document.createElement('a'),{href:url,download:title.replace(/[<>:"/\\|?*\p{Cc}]/gu,'-')+'.txt'}).click();
    setTimeout(()=>URL.revokeObjectURL(url),60_000);
  };
  start.onclick=async()=>{
    if(job||!first.reportValidity()||!last.reportValidity())return;
    const from=first.valueAsNumber,to=last.valueAsNumber;
    if(to<from){
      status.textContent=label('Последняя страница должна быть не раньше первой.','The end page must follow the first page.');
      return;
    }
    const model=dropdown.value;
    const controller=new AbortController();job=controller;
    meter.max=to-from+1;meter.value=0;
    busy(true);
    try{
      const text=await recognize(pdf,from,to,model,controller.signal,(page,percent)=>{
        status.textContent=label('Страница ','Page ')+page+' / '+to+' · '+Math.round(100*percent)+'%';
        meter.value=page-from+percent;
      });
      controller.signal.throwIfAborted();
      if(!text){
        status.textContent=label('Текст не найден. Проверьте язык и диапазон страниц.','No text found. Check the language and page range.');
        return;
      }
      resultLanguage=models.find(([code])=>code===model)![2];
      title=book.title.slice(0,120)+' · OCR '+from+(from===to?'':'–'+to);
      status.textContent=label('Проверьте текст. Здесь можно исправить ошибки распознавания.',
        'Check the text and correct any recognition errors here.');
      output.value=text;
      save.hidden=open.hidden=output.hidden=false;
      output.focus();
    }catch{
      status.textContent=controller.signal.aborted?label('Распознавание остановлено.','Recognition stopped.'):
        label('Не удалось распознать текст. Попробуйте одну страницу.','Recognition failed. Try one page.');
    }finally{
      busy(false);job=undefined;
      if(!output.hidden){start.hidden=true;fields.hidden=true;info.hidden=true;}
    }
  };
  document.body.append(dialog);dialog.showModal();
}
