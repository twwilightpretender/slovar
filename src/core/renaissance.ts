export const isBbi=(n:string)=>/^The BBI Combinatory Dictionary of English\.mdx$/i.test(n);
export const isActivator=(n:string)=>/^Longman Activator 2th edition\.mdx$/i.test(n);
export const isOxford=(n:string)=>/^Oxford Collocations\.mdx$/i.test(n);
export const isDwdsProfile=(n:string)=>/^DWDS - Wortprofil\.mdx$/i.test(n);
export const isDwdsArticle=(n:string)=>/^DWDS - Artikel\.mdx$/i.test(n);
export const isCollins=(n:string)=>/^Collins_English_Dictionary\.mdx$/i.test(n);
export const isRey=(n:string)=>/^fra-fra_AlainReyDHLF_1_0GD\.dsl(?:\.dz)?$/i.test(n);
export interface LexHit {entry:number;h:string}
export interface LexResult {title:string;definition?:string;target?:LexHit;hits:LexHit[];ambiguous?:boolean;rows?:{label:string;text:string}[];options?:{key:string;label:string}[];scanned:number;failed:number}
export function bbiCodes(html:string){
 const codes=new Set<string>();
 // Only the leading grammatical notation of a numbered item, or the
 // unnumbered notation immediately following a heading.
 for(const m of html.matchAll(/(?:<span class="number">[^<]*<\/span>|<\/div>)\s*\(([A-Sa-s])(?=[;),\s])/g)){
  if(m[1]==='d'||m[1]==='s'||/^[A-S]$/.test(m[1]))codes.add(m[1]);
 }
 return [...codes];
}
export function bbiDefinitions(html:string){
 const out=new Map<string,string>();
 for(const m of html.matchAll(/<b>\s*([A-S](?:,\s*d)?|s)\s*<\/b><\/font>\s*=\s*([^<]+)/g)){
  for(const k of m[1].split(',').map(s=>s.trim()))out.set(k,m[2].trim());
 }
 return out;
}
export function activatorAnchors(html:string){return [...new Set([...html.matchAll(/\b(?:name|id)\s*=\s*["']?(filepos\d+)\b/gi)].map(m=>m[1]))];}
export function activatorRefs(html:string){return [...new Set([...html.matchAll(/href\s*=\s*["']#(filepos\d+)["']/gi)].map(m=>m[1]))];}
