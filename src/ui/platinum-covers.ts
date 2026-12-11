import {dictionaryCover} from '../core/dictionary-cover';
// Generic original artwork for the local-file edition; no hosted catalogue.
const urls=import.meta.glob<string>('../assets/platinum-covers/*.png',{eager:true,query:'?url&no-inline',import:'default'});
const books=Object.entries(urls).sort(([a],[b])=>a.localeCompare(b)).map(([,url])=>url);
export const coverReserve=books[0];
const coverCacheLimit=1024;
const coverCache=new Map<string,string>();
let localCovers = new Map<string,string>();
export function setCoverPack(covers: Map<string,string>) { localCovers = covers; }
export function coverById(id:string):string{
 if(!id)return coverReserve;
 const approved=localCovers.get(id);if(approved)return approved;
 const cached=coverCache.get(id);
 if(cached){
  coverCache.delete(id);
  coverCache.set(id,cached);
  return cached;
 }
 const url=dictionaryCover(id);
 if(coverCache.size===coverCacheLimit)coverCache.delete(coverCache.keys().next().value!);
 coverCache.set(id,url);
 return url;
}
export const launcherCovers=()=>books.slice(0,9).map((url,id)=>({id,url}));
