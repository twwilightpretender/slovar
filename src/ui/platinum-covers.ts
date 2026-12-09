import {dictionaryCover} from '../core/dictionary-cover';
// Generic original artwork for the local-file edition; no hosted catalogue.
const urls=import.meta.glob<string>('../assets/platinum-covers/*.png',{eager:true,query:'?url&no-inline',import:'default'});
const books=Object.entries(urls).sort(([a],[b])=>a.localeCompare(b)).map(([,url])=>url);
export const coverReserve=books[0];
const coverCache=new Map<string,string>();
export function coverById(id:string):string{
 if(!id)return coverReserve;
 const cached=coverCache.get(id);if(cached)return cached;
 const url=dictionaryCover(id);
 if(coverCache.size>=4096)coverCache.clear();coverCache.set(id,url);return url;
}
export const launcherCovers=()=>books.slice(0,9).map((url,id)=>({id,url}));
