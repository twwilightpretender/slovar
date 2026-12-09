import {tr} from './locale';
import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { splitBookText, type ImportedBook, type BookPart } from './reader-epub';

GlobalWorkerOptions.workerSrc=workerUrl;
const LIMIT=100*1024*1024, MAX_PAGES=2000, MAX_TEXT=20*1024*1024;
const label=(s:unknown)=>typeof s==='string'?s.replace(/\s+/gu,' ').trim().slice(0,500):'';

// Text and boundary offsets are computed together, so PDF selections can use
// exactly the same immutable section text as the existing citation store.
export function pdfText(content:Awaited<ReturnType<PDFPageProxy["getTextContent"]>>){
  const source=content.items.filter(item=>'str' in item);
  let raw='';const starts:number[]=[];
  for(const item of source){starts.push(raw.length);raw+=item.str;if(item.hasEOL)raw+='\n';}
  const keep=new Uint8Array(raw.length);
  let start=0;
  while(start<raw.length){
    const nl=raw.indexOf('\n',start),end=nl<0?raw.length:nl;
    const trimmed=raw.slice(start,end).trimEnd().length;
    for(let i=start;i<start+trimmed;i++)if(raw[i]!=='\u0000')keep[i]=1;
    if(nl>=0)keep[nl]=1;
    start=end+1;
  }
  let clean='';for(let i=0;i<raw.length;i++)if(keep[i])clean+=raw[i];
  const leading=clean.length-clean.trimStart().length, text=clean.trim();
  const map=new Uint32Array(raw.length+1);let n=0;
  for(let i=0;i<=raw.length;i++){map[i]=Math.max(0,Math.min(text.length,n-leading));if(keep[i])n++;}
  const items=source.map((item,i)=>({str:item.str,offsets:map.subarray(starts[i],starts[i]+item.str.length+1)}));
  return {text,items};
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
export async function importPdf(file:File,progress:(done:number,total:number)=>void, cancelled:()=>boolean):Promise<ImportedBook>{
  const pdf=await openPdf(file);
  try{
    if(pdf.numPages>MAX_PAGES)throw new Error(tr('PDF содержит более 2000 страниц.'));
    const [meta,labels]=await Promise.all([pdf.getMetadata().catch(()=>null),pdf.getPageLabels().catch(()=>null)]);
    const info=meta?.info as Record<string,unknown>|undefined;
    const title=label(info?.Title)||file.name.replace(/\.pdf$/i,'');
    const author=label(info?.Author)||undefined;
    const parts:BookPart[]=[];let total=0;
    for(let n=1;n<=pdf.numPages;n++){
      if(cancelled())throw new Error(tr('Импорт отменён.'));
      progress(n,pdf.numPages);
      const page=await pdf.getPage(n);
      try{
        const content=await page.getTextContent({includeMarkedContent:false});
        const {text}=pdfText(content);
        total+=text.length;if(total>MAX_TEXT)throw new Error(tr('Превышен лимит текста PDF (20 млн символов).'));
        const printed=labels?.[n-1];
        const chapter='Страница '+n+(printed&&printed!==String(n)?' (метка PDF: '+printed+')':'');
        const chunks=splitBookText(text);
        if(!chunks.length)chunks.push('');
        for(let i=0;i<chunks.length;i++)parts.push({title:chapter+(chunks.length>1?' · '+(i+1)+'/'+chunks.length:''),chapter,path:'page='+n,part:i+1,totalParts:chunks.length,text:chunks[i],page:n,pageLabel:printed||undefined});
      }finally{page.cleanup();}
    }
    return {title,author,parts,format:'pdf'};
  }catch(e){
    if(cancelled())throw new Error(tr('Импорт отменён.'));
    throw e;
  }finally{await pdf.loadingTask.destroy().catch(()=>{});}
}
