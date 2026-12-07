/** Reusable, independent content-addressed single-file optional language package.
 * The active marker is written only after all bytes and notices are available.
 * A failed update keeps the preceding release. The existing French/German
 * cache formats remain untouched. */
import type {Progress,PackageStatus} from './languages';
const validHash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function digest(response:Response){
 const bytes=await response.arrayBuffer();
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function paradigmPackage(language:string,label:string,maxCompressed:number,maxExpanded:number,notices:string[]){
 const cacheName='slovar-'+language+'-pack-v1';
 const folder=(base:string)=>new URL(language+'/',base);
 const marker=(base:string)=>new URL('.active',folder(base));
 const part=(base:string,hash:string)=>new URL('.data/'+hash+'/paradigms.gz',folder(base));
 const noticeKey=(base:string,hash:string,name:string)=>new URL('.data/'+hash+'/'+name,folder(base));
 let installing:Promise<void>|undefined;
 let remote:Promise<string|undefined>|undefined;
 async function release(base:string){
  const cache=await caches.open(cacheName),r=await cache.match(marker(base));
  if(!r)return;
  const hash=await r.text();
  if(!validHash(hash))throw Error('Некорректный '+label+' пакет');
  return {cache,hash};
 }
 async function request(url:URL,timeout=30000){
  const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error('Ошибка загрузки '+r.status);
  return r;
 }
 async function manifest(base:string,timeout?:number){
  const m=await (await request(new URL('manifest.json',folder(base)),timeout)).json();
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==1||!validHash(m['paradigms.gz']))throw Error('Некорректный манифест');
  return m['paradigms.gz'] as string;
 }
 async function status(base:string):Promise<PackageStatus>{
  const active=await release(base);
  if(!active)return {installed:false,current:false};
  remote??=manifest(base,2500).catch(()=>undefined);
  const latest=await remote;
  return {installed:true,current:!latest||latest===active.hash};
 }
 async function checked(r:Response,hash:string){
  const b=await r.arrayBuffer();
  if(b.byteLength>maxCompressed)throw Error('Слишком большой языковой пакет');
  return await digest(new Response(b))===hash;
 }
 function install(base:string,progress:Progress){
  installing??=(async()=>{
   progress('Проверка манифеста…');
   const hash=await manifest(base),cache=await caches.open(cacheName),key=part(base,hash);
   let r=await cache.match(key);
   if(!r||!await checked(r.clone(),hash)){
    progress('Загрузка парадигм…');
    r=await request(new URL('paradigms.gz',folder(base)));
    if(!await checked(r.clone(),hash))throw Error('Неверная контрольная сумма');
    await cache.put(key,r);
   }
   for(const name of notices){
    const address=noticeKey(base,hash,name);
    if(!await cache.match(address))await cache.put(address,await request(new URL(name,folder(base))));
   }
   // Notices are part of the installed package, accessible via the UI offline.
   await cache.put(marker(base),new Response(hash));
   remote=Promise.resolve(hash);
  })().finally(()=>{installing=undefined});
  return installing;
 }
 async function read(base:string,active:NonNullable<Awaited<ReturnType<typeof release>>>){
  const r=await active.cache.match(part(base,active.hash));
  if(!r?.body||!await checked(r.clone(),active.hash))throw Error('Языковой пакет повреждён. Обновите пакет.');
  const reader=r.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const dec=new TextDecoder('utf-8',{fatal:true});
  let size=0;const chunks:string[]=[];
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxExpanded)throw Error('Превышен размер языковых данных');chunks.push(dec.decode(value,{stream:true}));}
   chunks.push(dec.decode());return JSON.parse(chunks.join(''));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 async function readNotice(base:string,name:string){
  if(!notices.includes(name))throw Error('Неизвестный документ');
  const active=await release(base);
  const cached=active&&await active.cache.match(noticeKey(base,active.hash,name));
  return (cached||await request(new URL(name,folder(base)))).text();
 }
 return {status,install,release,read,readNotice};
}
