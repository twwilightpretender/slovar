import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { splitBookText, type ImportedBook, type BookPart } from './reader-epub';

GlobalWorkerOptions.workerSrc=workerUrl;
const LIMIT=100*1024*1024, MAX_PAGES=2000, MAX_TEXT=20*1024*1024;
const label=(s:unknown)=>typeof s==='string'?s.replace(/\s+/gu,' ').trim().slice(0,500):'';

export async function importPdf(file:File,progress:(done:number,total:number)=>void, cancelled:()=>boolean):Promise<ImportedBook>{
  if(file.size>LIMIT)throw new Error('PDF должен быть не больше 100 МиБ.');
  const data=new Uint8Array(await file.arrayBuffer());
  const base=new URL(import.meta.env.BASE_URL,document.baseURI);
  const local=(path:string)=>new URL('assets/pdf-support/'+path+'/',base).href;
  const task=getDocument({data,enableXfa:false,useWasm:false,useWorkerFetch:true,
    cMapUrl:local('cmaps'),cMapPacked:true,standardFontDataUrl:local('standard_fonts'),
    disableFontFace:true,useSystemFonts:false,stopAtErrors:true});
  // No password prompt or attempt to circumvent encryption.
  let locked=false;
  task.onPassword=()=>{locked=true;void task.destroy().catch(()=>{});};
  try{
    const pdf=await task.promise;
    if(pdf.numPages>MAX_PAGES)throw new Error('PDF содержит более 2000 страниц.');
    const [meta,labels]=await Promise.all([pdf.getMetadata().catch(()=>null),pdf.getPageLabels().catch(()=>null)]);
    const info=meta?.info as Record<string,unknown>|undefined;
    const title=label(info?.Title)||file.name.replace(/\.pdf$/i,'');
    const author=label(info?.Author)||undefined;
    const parts:BookPart[]=[];let total=0,textPages=0;
    for(let n=1;n<=pdf.numPages;n++){
      if(cancelled())throw new Error('Импорт отменён.');
      progress(n,pdf.numPages);
      const page=await pdf.getPage(n);
      try{
        const content=await page.getTextContent({includeMarkedContent:false});
        const lines:string[]=[];let line='';
        for(const item of content.items){
          if(!('str' in item))continue;
          // Preserve source text order; never guess multi-column order or repair hyphenation.
          const str=item.str;
          if(str)line+=str; // PDF.js already emits spaces between words.
          if(item.hasEOL){lines.push(line.trimEnd());line='';}
        }
        if(line)lines.push(line.trimEnd());
        const text=lines.join('\n').replace(/\u0000/g,'').trim();
        if(text)textPages++;
        total+=text.length;if(total>MAX_TEXT)throw new Error('Превышен лимит текста PDF (20 млн символов).');
        const printed=labels?.[n-1];
        const chapter='Страница '+n+(printed&&printed!==String(n)?' (метка PDF: '+printed+')':'');
        const chunks=splitBookText(text);
        if(!chunks.length)chunks.push('');
        for(let i=0;i<chunks.length;i++)parts.push({title:chapter+(chunks.length>1?' · '+(i+1)+'/'+chunks.length:''),chapter,path:'page='+n,part:i+1,totalParts:chunks.length,text:chunks[i],page:n,pageLabel:printed||undefined});
      }finally{page.cleanup();}
    }
    if(!textPages)throw new Error('В PDF нет текстового слоя. Скан сначала нужно распознать (OCR).');
    return {title,author,parts,format:'pdf'};
  }catch(e){
    if(cancelled())throw new Error('Импорт отменён.');
    if(locked)throw new Error('PDF защищён паролем; такой импорт не поддерживается.');
    throw e;
  }finally{await task.destroy().catch(()=>{});}
}
