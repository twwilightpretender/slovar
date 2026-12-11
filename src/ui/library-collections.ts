import {preferenceGet,preferenceSet} from '../private/profile-storage';
import {smartGroups,removeSmartGroup} from './smart-librarian';
// Collections are source-ID snapshots. They never alter the original files,
// existing groups, or enabled flags.
export interface Collection {id:string;name:string;members:string[]}
const key='library-collections-v1';
const valid=(c:Collection)=>c&&typeof c.id==='string'&&/^lib:[a-z0-9-]+$/.test(c.id)&&typeof c.name==='string'&&Array.isArray(c.members)&&c.members.every(id=>typeof id==='string');
function savedCollections():Collection[] {
 return JSON.parse(preferenceGet(key)??'[]');
}
let items:Collection[]=[];
try{items=savedCollections().filter(valid);}catch{/* Unreadable collections stay on disk. */}
export const collections=()=>[...items,...smartGroups()];
export const collection=(id:string)=>collections().find(c=>c.id===id);
function persist(change:(items:Collection[])=>Collection[]|undefined){
 try{
   // Other tabs can finish a save after this tab loaded. Re-read before editing.
   const latest=savedCollections();
   if(!Array.isArray(latest)||!latest.every(valid))return false;
   const next=change(latest);
   if(!next)return false;
   preferenceSet(key,JSON.stringify(next));items=next;return true;
 }catch{return false;}
}
export function createCollection(name:string,members:string[]){
 const id='lib:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
 const item={id,name:name.trim().slice(0,100),members:[...new Set(members)]};
 return item.name&&item.members.length&&persist(items=>[...items,item])?item:undefined;
}
export function removeCollection(id:string){return id.startsWith('lib:smart-')?removeSmartGroup(id):persist(items=>items.filter(c=>c.id!==id));}

export function updateCollection(id:string,name:string,members:string[]){
 const title=name.trim().slice(0,100);
 if(!title||!members.length)return undefined;
 let updated:Collection|undefined;
 const saved=persist(items=>{
   const prior=items.find(c=>c.id===id);
   if(!prior)return;
   const item={...prior,name:title,members:[...new Set(members)]};
   updated=item;return items.map(c=>c.id===id?item:c);
 });
 return saved?updated:undefined;
}
export const editableCollection=(id:string)=>items.some(c=>c.id===id);
