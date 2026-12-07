// Independent content-addressed English lexical extension. No change to En morphology.
import type {Progress} from './languages';
export const lexicalParts=['wordnet.gz','roget.gz','corpus.gz'] as const;
export type LexicalPart=typeof lexicalParts[number];
export const lexicalNotices=['NOTICE.txt','UD-LICENSE.txt','UD-README.txt','WORDNET-LICENSE.txt','ROGET-NOTICE.txt'] as const;
type Notice=typeof lexicalNotices[number];
type Manifest=Record<LexicalPart|Notice,string>;
const names=[...lexicalParts,...lexicalNotices];
const cacheName='slovar-en-lex-v1';
const folder=(base:string)=>new URL('en-lex/',base);
const marker=(base:string)=>new URL('.active',folder(base));
const key=(base:string,name:string,hash:string)=>new URL('.data/'+hash+'/'+name,folder(base));
const valid=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function checked(value:unknown):Manifest{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==names.length||!names.every(n=>Object.hasOwn(value,n)&&valid((value as Manifest)[n])))throw Error('Некорректный манифест английского лексикона');
 return value as Manifest;
}
async function bytes(r:Response,max:number){
 if(!r.body)throw Error('Пустой ответ');
 const reader=r.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max)throw Error('Превышен размер пакета');chunks.push(new Uint8Array(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.byteLength;}return out;
}
async function verified(r:Response,name:string,hash:string){
 const b=await bytes(r,name.endsWith('.gz')?16*1024*1024:256*1024);
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==hash)throw Error('Неверная контрольная сумма: '+name);
 return b;
}
export async function activeLexicon(base:string){
 const cache=await caches.open(cacheName),r=await cache.match(marker(base));
 if(!r)return;
 return {cache,files:checked(await r.json())};
}
let installing:Promise<void>|undefined;
export function installLexicon(base:string,progress:Progress){
 installing??=(async()=>{
  const r=await fetch(new URL('manifest.json',folder(base)),{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Манифест недоступен: '+r.status);
  const files=checked(JSON.parse(new TextDecoder().decode(await bytes(r,16384))));
  const cache=await caches.open(cacheName);
  let done=0;
  for(const name of names){
   progress('Лексикон: '+done+' / '+names.length+' · '+name);
   const address=key(base,name,files[name]);const old=await cache.match(address);
   let okay=false;
   if(old)try{await verified(old,name,files[name]);okay=true;}catch{/* repair */}
   if(!okay){
    const response=await fetch(new URL(name,folder(base)),{cache:'no-store',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Ошибка загрузки '+name+': '+response.status);
    const b=await verified(response,name,files[name]);
    await cache.put(address,new Response(b));
   }
   done++;
  }
  await cache.put(marker(base),Response.json(files));
  progress('Лексический пакет готов');
 })().finally(()=>{installing=undefined;});
 return installing;
}
type Release=NonNullable<Awaited<ReturnType<typeof activeLexicon>>>;
async function part(base:string,active:Release,name:LexicalPart|Notice){
 const r=await active.cache.match(key(base,name,active.files[name]));
 if(!r)throw Error('Часть пакета недоступна: '+name+'. Обновите пакет.');
 return verified(r,name,active.files[name]);
}
export async function readLexicalPart(base:string,active:Release,name:LexicalPart){
 const b=await part(base,active,name);
 const expanded=await bytes(new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))),80*1024*1024);
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(expanded));
}
export async function lexicalNotice(base:string,name:Notice){
 if(!lexicalNotices.includes(name))throw Error('Неизвестный документ');
 const release=await activeLexicon(base);
 if(!release)throw Error('Сначала подключите лексический пакет.');
 return new TextDecoder().decode(await part(base,release,name));
}
