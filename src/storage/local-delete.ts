import type {Source} from '../core/protocol';
import {groupSources,type Entry} from './folder';

export interface LocalEntry extends Entry {handle?:FileSystemFileHandle}
export interface DeleteFile {path:string;file:File;handle:FileSystemFileHandle}
export interface DeletePlan {id:string;files:DeleteFile[];retained:string[]}
const owned=(s:Source)=>[s.main,...s.mdd,...Object.values(s.aux)];
/** Only files with unique, proven source ownership; never shared images/fonts/CSS. */
export function planLocalDeletion(entries:readonly LocalEntry[],id:string):DeletePlan{
 const all=groupSources([...entries]),source=all.find(s=>s.id===id);
 if(!source)throw new Error('Словарь не найден в выбранной папке.');
 const files:DeleteFile[]=[],retained:string[]=[];
 for(const file of new Set(owned(source))){
  const matches=entries.filter(e=>e.file===file);
  if(matches.length!==1)throw new Error('Неоднозначная принадлежность файла. Удаление запрещено.');
  const e=matches[0];
  const parts=e.path.split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'||p.includes('\\')||p.includes('\0'))||entries.filter(x=>x.path===e.path).length!==1)
    throw new Error('Неоднозначный путь. Удаление запрещено.');
  if(all.some(s=>s.id!==id&&owned(s).includes(file))){
    if(file===source.main)throw new Error('Основной файл используется другим словарём.');
    retained.push(e.path);continue;
  }
  if(!e.handle||e.handle.kind!=='file'||e.handle.name!==parts.at(-1))throw new Error('Нет подтверждённого доступа к файлу.');
  files.push({path:e.path,file,handle:e.handle});
 }
 if(!files.some(e=>e.path===id))throw new Error('Не удалось подтвердить основной файл.');
 // Main file last: a partial failure is explicit; never recursively remove folders.
 files.sort((a,b)=>Number(a.path===id)-Number(b.path===id));
 return {id,files,retained};
}
type WritableRoot=FileSystemDirectoryHandle&{requestPermission(options:{mode:'readwrite'}):Promise<PermissionState>};
export async function askDeletePermission(root:FileSystemDirectoryHandle){
 const request=(root as WritableRoot).requestPermission;
 return typeof request==='function'&&await request.call(root,{mode:'readwrite'})==='granted';
}
export async function executeLocalDeletion(root:FileSystemDirectoryHandle,plan:DeletePlan,current:()=>boolean){
 const removed:string[]=[];
 const check=()=>{if(!current())throw new Error('Подключённая библиотека изменилась. Удаление остановлено.');};
 const resolve=async(e:DeleteFile)=>{
  check();
  const parts=e.path.split('/'),name=parts.pop()!;
  let parent=root;
  for(const p of parts)parent=await parent.getDirectoryHandle(p);
  const handle=await parent.getFileHandle(name);
  if(!await handle.isSameEntry(e.handle))throw new Error('Файл заменён: '+e.path);
  const f=await handle.getFile();
  if(f.size!==e.file.size||f.lastModified!==e.file.lastModified)throw new Error('Файл изменился: '+e.path);
  check();return {parent,name};
 };
 try{
  // Check all files before making any change. Repeat immediately before each removal.
  for(const e of plan.files)await resolve(e);
  for(const e of plan.files){
   const {parent,name}=await resolve(e);
   check();await parent.removeEntry(name,{recursive:false});removed.push(e.path);
  }
  return {removed,error:undefined};
 }catch(e){return {removed,error:e instanceof Error?e.message:String(e)};}
}
