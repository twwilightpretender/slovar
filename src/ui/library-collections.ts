import {preferenceGet,preferenceSet} from '../private/profile-storage';
import {smartGroups,removeSmartGroup} from './smart-librarian';
// Collections are source-ID snapshots. They never alter the original files,
// existing groups, or enabled flags.
export interface Collection {id:string;name:string;members:string[]}
const key='library-collections-v1';
let items:Collection[]=[];
try{
 const raw=JSON.parse(preferenceGet(key)||'[]');
 if(Array.isArray(raw))items=raw.filter(c=>c&&typeof c.id==='string'&&/^lib:[a-z0-9-]+$/.test(c.id)&&typeof c.name==='string'&&Array.isArray(c.members)&&c.members.every((id:unknown)=>typeof id==='string'));
}catch{}
export const collections=()=>[...items,...smartGroups()];
export const collection=(id:string)=>collections().find(c=>c.id===id);
function persist(next:Collection[]){
 try{preferenceSet(key,JSON.stringify(next));items=next;return true;}catch{return false;}
}
export function createCollection(name:string,members:string[]){
 const id='lib:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
 const item={id,name:name.trim().slice(0,100),members:[...new Set(members)]};
 return item.name&&item.members.length&&persist([...items,item])?item:undefined;
}
export function removeCollection(id:string){return id.startsWith('lib:smart-')?removeSmartGroup(id):persist(items.filter(c=>c.id!==id));}

export function updateCollection(id:string,name:string,members:string[]){
 const prior=items.find(c=>c.id===id);if(!prior)return undefined;
 const item={id,name:name.trim().slice(0,100),members:[...new Set(members)]};
 return item.name&&item.members.length&&persist(items.map(c=>c.id===id?item:c))?item:undefined;
}
export const editableCollection=(id:string)=>items.some(c=>c.id===id);
