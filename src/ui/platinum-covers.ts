// Generic original artwork for the local-file edition; no hosted catalogue.
const urls=import.meta.glob<string>('../assets/platinum-covers/*.png',{eager:true,query:'?url&no-inline',import:'default'});
const books=Object.entries(urls).sort(([a],[b])=>a.localeCompare(b)).map(([,url])=>url);
export const coverReserve=books[0];
export const coverByName=(name:string)=>{let h=2166136261;for(const c of name.normalize('NFKC').toLowerCase())h=Math.imul(h^c.codePointAt(0)!,16777619);return books[(h>>>0)%books.length];};
export const launcherCovers=()=>books.slice(0,9).map((url,id)=>({id,url}));
