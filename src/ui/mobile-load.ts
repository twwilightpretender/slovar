import type {Source} from '../core/protocol';
export type SourceLoad={count:number;basis:'observed'|'header'|'estimated';weight:number};
export type CountRecord={signature:string;count:number};
export type Preset={name:string;ids:string[]};
const validCount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=100_000_000;
export function countSignature(s:Source):string {
  const part=(f:File)=>[f.name,f.size,f.lastModified];
  return JSON.stringify([s.format,part(s.main),Object.keys(s.aux).sort().filter(k=>/^(idx|syn)/.test(k)).map(k=>[k,part(s.aux[k])])]);
}
export function parseCounts(raw:string):Record<string,CountRecord>{
  const result:Record<string,CountRecord>=Object.create(null);
  try{const x=JSON.parse(raw);if(x&&typeof x==='object'&&!Array.isArray(x))for(const [id,v] of Object.entries(x)){
    const c=v as CountRecord;if(c&&typeof c.signature==='string'&&validCount(c.count))result[id]=c;
  }}catch{}
  return result;
}
export function parsePresets(raw:string):Preset[]{
  try{const a=JSON.parse(raw);if(Array.isArray(a))return a.filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&x.name.length<=60&&Array.isArray(x.ids)&&x.ids.every((id:unknown)=>typeof id==='string')).slice(0,30).map(x=>({name:x.name,ids:[...new Set<string>(x.ids)]}));}catch{}
  return [];
}
async function headerCount(s:Source):Promise<number|undefined>{
  try{
    if(s.format==='mdx'){
      const n=new DataView(await s.main.slice(0,4).arrayBuffer()).getUint32(0);
      if(n<4||n>262144||n+48>s.main.size)return;
      const hdr=new TextDecoder('utf-16le').decode(await s.main.slice(4,4+n).arrayBuffer());
      const version=Number(/GeneratedByEngineVersion="([^"]+)"/i.exec(hdr)?.[1]);
      if(!Number.isFinite(version)||version<2||version>=3)return;
      const view=new DataView(await s.main.slice(n+8,n+24).arrayBuffer());
      const count=Number(view.getBigUint64(8));
      if(validCount(count))return count;
    }
    if(s.format==='stardict'&&s.main.size<=262144){
      const text=await s.main.text();
      const n=Number(/^wordcount=(\d+)\s*$/m.exec(text)?.[1]);
      const syn=/^synwordcount=(\d+)\s*$/m.exec(text);
      const hasSyn=Object.keys(s.aux).some(k=>k.startsWith('syn'));
      if(validCount(n)&&(!hasSyn||syn)){const sum=n+Number(syn?.[1]||0);if(validCount(sum))return sum;}
    }
  }catch{/* malformed header: size-based estimate only */}
}
export async function estimateSource(s:Source,known?:CountRecord):Promise<SourceLoad>{
  const factor=s.format==='dsl'?1.5:s.format==='slob'?1.4:s.format==='gls'?1.1:1;
  if(known&&known.signature===countSignature(s)&&validCount(known.count))return {count:known.count,basis:'observed',weight:known.count*factor};
  const n=await headerCount(s);
  if(n!==undefined)return {count:n,basis:'header',weight:n*factor};
  // Rough heuristic, not a byte-level RAM prediction. Resource archives are excluded.
  const bytes=s.format==='stardict'?(s.aux.idx??s.aux['idx.gz']??s.aux['idx.dz']??s.main).size:s.main.size;
  const perEntry=s.format==='gls'?120:s.format==='dsl'&&!/\.(dz|gz)$/i.test(s.main.name)?100:28;
  const count=Math.max(1,Math.min(100_000_000,Math.ceil(bytes/perEntry)));
  return {count,basis:'estimated',weight:count*factor*1.35};
}
export function summarizeLoad(ids:Iterable<string>,estimates:ReadonlyMap<string,SourceLoad>){
  let count=0,weight=0,estimated=0,n=0;
  for(const id of new Set(ids)){const s=estimates.get(id);if(!s)continue;n++;count+=s.count;weight+=s.weight;if(s.basis==='estimated')estimated++;}
  const level=weight<=300_000?0:weight<=1_000_000?1:weight<=2_000_000?2:3;
  return {n,count,weight,estimated,level,percent:n?Math.min(100,Math.max(3,weight/2_000_000*100)):0};
}
