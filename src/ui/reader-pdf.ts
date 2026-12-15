import {tr} from './locale';
import {pageText} from '../core/pdf-offsets';
import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { splitBookText, type ImportedBook, type BookPart } from './reader-epub';
import {nativeMarks,type ImportedMark} from './reader-pdf-mark';

GlobalWorkerOptions.workerSrc=workerUrl;
const LIMIT=100*1024*1024, MAX_PAGES=2000, MAX_TEXT=20*1024*1024;
const label=(s:unknown)=>typeof s==='string'?s.replace(/\s+/gu,' ').trim().slice(0,500):'';

export function pdfText(content:Awaited<ReturnType<PDFPageProxy['getTextContent']>>,withOffsets=true){
  return pageText(content.items.filter(item=>'str' in item),withOffsets);
}
export async function openPdf(file:Blob,visual=false){
  if(file.size>LIMIT)throw new Error(tr('PDF должен быть не больше 100 МиБ.'));
  const data=new Uint8Array(await file.arrayBuffer());
  const base=new URL(import.meta.env.BASE_URL,document.baseURI);
  const local=(path:string)=>new URL('assets/pdf-support/'+path+'/',base).href;
  const task=getDocument({data,enableXfa:false,useWasm:visual&&import.meta.env.MODE!=='private-unified',useWorkerFetch:true,
    cMapUrl:local('cmaps'),cMapPacked:true,standardFontDataUrl:local('standard_fonts'),
    wasmUrl:local('wasm'),iccUrl:local('iccs'),disableFontFace:!visual,useSystemFonts:visual,stopAtErrors:!visual});
  let locked=false;
  task.onPassword=()=>{locked=true;void task.destroy().catch(()=>{});};
  try{return await task.promise;}catch(e){await task.destroy().catch(()=>{});if(locked)throw new Error(tr('PDF защищён паролем; такой импорт не поддерживается.'));throw e;}
}
export interface ImportedPdf extends ImportedBook {annotations:ImportedMark[];incomplete:boolean}
export async function importPdf(file:File,progress:(done:number,total:number)=>void, cancelled:()=>boolean):Promise<ImportedPdf>{
  const pdf=await openPdf(file);
  try{
    if(pdf.numPages>MAX_PAGES)throw new Error(tr('PDF содержит более 2000 страниц.'));
    const [meta,labels]=await Promise.all([pdf.getMetadata().catch(()=>null),pdf.getPageLabels().catch(()=>null)]);
    const info=meta?.info as Record<string,unknown>|undefined;
    const title=label(info?.Title)||file.name.replace(/\.pdf$/i,'');
    const author=label(info?.Author)||undefined;
    const parts:BookPart[]=[];let total=0;
    const annotations:ImportedMark[]=[];let budget=16*1024*1024,incomplete=false;
    for(let n=1;n<=pdf.numPages;n++){
      if(cancelled())throw new Error(tr('Импорт отменён.'));
      progress(n,pdf.numPages);
      const page=await pdf.getPage(n);
      try{
        // The text and annotation lists are independent requests to PDF.js.
        // Settle both before cleanup, without delaying text for broken notes.
        const [content,marks]=await Promise.allSettled([
          page.getTextContent({includeMarkedContent:false}),
          budget>0?page.getAnnotations():Promise.resolve([]),
        ]);
        if(content.status==='rejected')throw content.reason;
        const {text}=pdfText(content.value,false);
        total+=text.length;if(total>MAX_TEXT)throw new Error(tr('Превышен лимит текста PDF (20 млн символов).'));
        const printed=labels?.[n-1];
        const chapter='Страница '+n+(printed&&printed!==String(n)?' (метка PDF: '+printed+')':'');
        const chunks=splitBookText(text);
        if(!chunks.length)chunks.push('');
        try{
          if(marks.status==='rejected')incomplete=true;
          else if(marks.value.length)for(const mark of nativeMarks(marks.value,text,chunks,parts.length)){
            budget-=mark.comment.length+mark.quote.length+mark.pdf.coords.length*12;
            if(budget<0||annotations.length>=20000){budget=0;incomplete=true;break;}
            annotations.push(mark);
          }
        }catch{incomplete=true;} // malformed markup must not prevent reading
        for(let i=0;i<chunks.length;i++)parts.push({title:chapter+(chunks.length>1?' · '+(i+1)+'/'+chunks.length:''),chapter,path:'page='+n,part:i+1,totalParts:chunks.length,text:chunks[i],page:n,pageLabel:printed||undefined});
      }finally{page.cleanup();}
    }
    return {title,author,parts,format:'pdf',annotations,incomplete};
  }catch(e){
    if(cancelled())throw new Error(tr('Импорт отменён.'));
    throw e;
  }finally{await pdf.loadingTask.destroy().catch(()=>{});}
}
