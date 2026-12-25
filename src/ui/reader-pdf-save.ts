import {PermissionFlag,type PDFDocumentProxy} from 'pdfjs-dist';
import {label} from './reader-appearance';
import {allNotes} from './reader-research-store';
import type {SaveRequest,SaveResult} from './reader-pdf-writer.worker';

const blocked={
  signed:()=>label('Обнаружена цифровая подпись или поле подписи. Запись может нарушить подпись.','This PDF has a signature or signature field. Writing could invalidate the signature.'),
  protected:()=>label('PDF зашифрован или запрещает изменение пометок.','The PDF is encrypted or annotation changes are restricted.'),
  unsupported:()=>label('Безопасно записать разметку этого PDF не удалось.','The markup in this PDF could not be saved safely.'),
};
type SavePicker=(options:{suggestedName:string;types:{description:string;accept:Record<string,string[]>}[]})=>Promise<FileSystemFileHandle>;
const choose=import.meta.env?.MODE==='desktop'?undefined:(window as Window & {showSaveFilePicker?:SavePicker}).showSaveFilePicker?.bind(window);

function prepare(request:SaveRequest){
  const worker=new Worker(new URL('./reader-pdf-writer.worker.ts',import.meta.url),{type:'module'});
  let timer=0;
  return new Promise<SaveResult>((resolve,reject)=>{
    timer=window.setTimeout(()=>reject(Error(blocked.unsupported())),60000);
    worker.onmessage=({data}:MessageEvent<SaveResult>)=>resolve(data);
    worker.onerror=()=>reject(Error(blocked.unsupported()));
    worker.postMessage(request);
  }).finally(()=>{worker.terminate();clearTimeout(timer);});
}

async function sameFile(a:Blob,b:Blob){
  if(a.size!==b.size)return false;
  const chunk=1024*1024;
  for(let i=0;i<a.size;i+=chunk){
    const [x,y]=await Promise.all([a,b].map(file=>file.slice(i,i+chunk).arrayBuffer()));
    const right=new Uint8Array(y);
    if(new Uint8Array(x).some((n,j)=>n!==right[j]))return false;
  }
  return true;
}

// The system picker needs a fresh click after the worker finishes. Offer it
// only after preflight, so declining an export cannot create an empty file.
async function saveToFile(name:string,blob:Blob,source:Blob){
  const dialog=document.createElement('dialog');dialog.className='reader-book-dialog';
  const info=document.createElement('p');
  info.textContent=label('Выберите новый файл или тот же оригинал PDF. Замена потребует подтверждения.','Choose a new file or the original PDF. Replacing it requires confirmation.');
  const pick=document.createElement('button'),cancel=document.createElement('button');
  pick.className=cancel.className='chip';
  pick.textContent=label('Выбрать файл','Choose file');cancel.textContent=label('Отмена','Cancel');
  dialog.append(info,pick,cancel);document.body.append(dialog);
  const handle=await new Promise<FileSystemFileHandle|undefined>((resolve,reject)=>{
    dialog.onclose=()=>resolve(undefined);cancel.onclick=()=>dialog.close();
    pick.onclick=()=>{
      pick.disabled=true;
      choose!({suggestedName:name,types:[{description:'PDF',accept:{'application/pdf':['.pdf']}}]}).then(resolve,reject);
    };
    dialog.showModal();
  }).finally(()=>dialog.remove());
  if(!handle)return;
  const file=await handle.getFile();
  if(file.size){
    if(!await sameFile(file,source))throw Error(label('Этот файл отличается от оригинала. Сохраните новую копию.','That file differs from the original. Save a new copy.'));
    if(!confirm(label('Заменить исходный файл PDF? Сохраните резервную копию перед заменой.','Replace the original PDF? Keep a backup before replacing it.')))return;
  }
  const stream=await handle.createWritable();
  try{await stream.write(blob);await stream.close();}
  catch(e){await stream.abort().catch(()=>{});throw e;}
}

export function saveOptions(){
  const option=document.createElement('label'),check=document.createElement('input');
  check.type='checkbox';option.className='reader-language';
  option.append(check,label('Выбирать файл при сохранении PDF','Choose a file when saving PDF'));
  if(choose)document.querySelector('.reader-pdf-zoom')?.append(option);
  return {option,check};
}

export async function savePdf(source:Blob,pdf:PDFDocumentProxy,bookId:string,filename:string,pick:boolean,current:()=>boolean,cyrillic:()=>void){
  const [{info},permissions,all]=await Promise.all([pdf.getMetadata(),pdf.getPermissions(),allNotes()]);
  const meta=info as Record<string,unknown>;
  if(meta.IsSignaturesPresent)throw Error(blocked.signed());
  if(meta.EncryptFilterName||permissions&&!permissions.has(PermissionFlag.MODIFY_ANNOTATIONS))throw Error(blocked.protected());
  if(!current())return;
  const book=all.filter(n=>n.bookId===bookId),notes=book.filter(n=>n.pdf);
  const result=await prepare({source,pages:pdf.numPages,notes});
  if(!current())return;
  if('error' in result)throw Error(blocked[result.error]());
  const revisions=new Map(book.map(n=>[n.id,n.revision]));
  const latest=(await allNotes()).filter(n=>n.bookId===bookId);
  if(!current())return;
  if(latest.length!==book.length||latest.some(n=>!revisions.has(n.id)||revisions.get(n.id)!==n.revision)){
    throw Error(label('Пометки изменились. Повторите сохранение.','Annotations changed. Try saving again.'));
  }
  const warnings=[];
  if(result.unknown)warnings.push(label('Есть неподдерживаемые пометки или формы. Проверьте их в копии.','Some annotations or forms are unsupported. Check them in the copy.'));
  if(notes.length!==book.length)warnings.push(label('Цитаты без координат останутся только в заметках.','Quotes without coordinates will remain in local notes only.'));
  if(warnings.length&&!confirm([...warnings,label('Сохранить копию PDF?','Save a PDF copy?')].join('\n')))return;
  if(notes.some(n=>/\p{Script=Cyrillic}/u.test(n.comment)))cyrillic();
  const name=filename.replace(/\.pdf$/i,'').replace(/[\\/:*?"<>|]/g,'-')+'-annotated.pdf';
  if(import.meta.env?.MODE==='desktop'){
    await window.platinumDesktop!.savePdf(name,new Uint8Array(await result.blob.arrayBuffer()));
    return;
  }
  if(pick&&!warnings.length){await saveToFile(name,result.blob,source);return;}
  const url=URL.createObjectURL(result.blob);
  Object.assign(document.createElement('a'),{href:url,download:name}).click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
