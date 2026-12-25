import type {Source} from '../core/protocol';
import type {Entry} from './folder';

interface Grant {token:string;path:string;name:string;lastModified:number;size:number}
interface Folder {name:string;starter?:boolean;files:Grant[];skipped:number}
type Action='locked'|'discover'|'everywhere'|'customize'|'continueBook'|'inspect'|'editions'|'shelves'|'readingStats'|'obsidian'|'concordance'|'voice'|'safe'|'recovered'|'folder'|'forget'|'welcome'|'book'|'import'|'starter'|'changed'|'refresh'|'backup'|'backups'|'updated';
export interface UpdateInfo {version:string;pending:string|null;auto:boolean;busy:boolean}
interface Desktop {
  speak(request:{text:string;language:string;rate:number}):Promise<'ok'|'voice'|'invalid'|'stopped'|'unavailable'>;
  silence():Promise<void>;
  fault(kind:'ui'|'book'|'dictionary'):void;
  starter():Promise<Folder|null>;
  showStarter():Promise<void>;
  updateInfo():Promise<UpdateInfo>;
  updateToggle():Promise<UpdateInfo>;
  updateCheck():Promise<UpdateInfo|null>;
  backup(json:string):Promise<number|null|false>;
  checkBackups():Promise<{valid:number;invalid:number;latest:number|null}|null>;
  obsidian(request:{mode:'folder'|'zip';notes:unknown[];english:boolean}):Promise<string|null>;
  backupInfo():Promise<number|null>;
  backups():Promise<string>;
  openFolder():Promise<Folder|null>;
  resumeFolder():Promise<Folder|null>;
  forgetFolder():Promise<boolean>;
  saveAnki(cards:unknown[]):Promise<boolean>;
  savePdf(name:string,bytes:Uint8Array):Promise<boolean>;
  openBook():Promise<Grant|null>;
  nextBook():Promise<Grant|null>;
  listen(callback:(action:Action)=>void):Promise<number>;
}
declare global { interface Window { platinumDesktop?:Desktop } }

// Structured clone copies these fields without sending dictionary contents.
// Only the main process knows the absolute path and validates each byte range.
class DiskFile {
  token:string;
  name:string;
  lastModified:number;
  size:number;
  offset=0;
  constructor(grant:Grant){
    this.token=grant.token;this.name=grant.name;
    this.lastModified=grant.lastModified;this.size=grant.size;
  }
  slice(start=0,end=this.size){
    const clamp=(n:number)=>n<0?Math.max(0,this.size+Math.trunc(n)):Math.min(Math.trunc(n)||0,this.size);
    const from=clamp(start);
    const part=Object.assign(Object.create(DiskFile.prototype) as DiskFile,this);
    part.offset+=from;part.size=Math.max(0,clamp(end)-from);
    return part;
  }
  async response(signal?:AbortSignal){
    const response=await fetch('/_read/'+this.token+'?start='+this.offset+'&end='+(this.offset+this.size),{cache:'no-store',signal});
    if(!response.ok)throw Error('Файл недоступен или изменён. Подключите папку заново.');
    return response;
  }
  async arrayBuffer(){return (await this.response()).arrayBuffer();}
  async text(){return (await this.response()).text();}
  stream(){
    const controller=new AbortController();
    const response=this.response(controller.signal);
    let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
    return new ReadableStream<Uint8Array>({
      async pull(target){
        reader??=(await response).body?.getReader();
        const chunk=await reader?.read();
        if(!chunk||chunk.done)target.close();else target.enqueue(chunk.value);
      },
      cancel(){controller.abort();return reader?.cancel();}
    });
  }
}
export function attachFiles(sources:Source[]){
  for(const s of sources){
    for(const file of [s.main,...s.mdd,...Object.values(s.aux),...Object.values(s.res)]){
      if(file&&'token' in file&&typeof file.token==='string'&&!(file instanceof DiskFile)){
        Object.setPrototypeOf(file,DiskFile.prototype);
      }
    }
  }
}
export function folderEntries(folder:Folder):Entry[]{
  return folder.files.map(item=>({path:item.path,file:new DiskFile(item) as unknown as File}));
}
export async function readBook(item:Grant){
  const body=await new DiskFile(item).response();
  return new File([await body.blob()],item.name,{lastModified:item.lastModified});
}
