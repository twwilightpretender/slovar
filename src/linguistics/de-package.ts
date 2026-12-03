// An independent, content-addressed, optional German offline package.
const cacheName='slovar-de-pack-v1';
const folder=(base:string)=>new URL('de/',base);
const part=(base:string,hash:string)=>new URL('.data/'+hash+'/paradigms.gz',folder(base));
const marker=(base:string)=>new URL('.active',folder(base));
const validHash=(hash:unknown):hash is string=>typeof hash==='string' && /^[a-f0-9]{64}$/.test(hash);
async function digest(response:Response) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function germanRelease(base:string) {
  const cache=await caches.open(cacheName);
  const markerResponse=await cache.match(marker(base));
  if(!markerResponse)return;
  const hash=await markerResponse.text();
  if(!validHash(hash))throw Error('Некорректный немецкий пакет');
  return {cache,hash};
}
export async function germanStatus(base:string){return !!await germanRelease(base)}
async function fetchChecked(url:URL) {
  const r=await fetch(url,{cache:'no-store'});
  if(!r.ok)throw Error('Ошибка загрузки '+r.status);
  return r;
}
let installing:Promise<void>|undefined;
export function installGerman(base:string,progress:(value:string)=>void) {
  installing??=(async()=>{
    progress('Проверка манифеста…');
    const manifest=await (await fetchChecked(new URL('manifest.json',folder(base)))).json();
    const hash=manifest?.['paradigms.gz'];
    if(!validHash(hash) || Object.keys(manifest).length!==1)throw Error('Некорректный манифест');
    const cache=await caches.open(cacheName),key=part(base,hash);
    let response=await cache.match(key);
    if(!response||await digest(response.clone())!==hash){
      progress('Загрузка немецких парадигм…');
      response=await fetchChecked(new URL('paradigms.gz',folder(base)));
      if(await digest(response.clone())!==hash)throw Error('Неверная контрольная сумма');
      await cache.put(key,response);
    }
    await cache.put(marker(base),new Response(hash));
  })().finally(()=>{installing=undefined});
  return installing;
}
export async function readGerman(base:string,release:NonNullable<Awaited<ReturnType<typeof germanRelease>>>) {
  const r=await release.cache.match(part(base,release.hash));
  if(!r?.body||await digest(r.clone())!==release.hash)throw Error('Немецкий пакет повреждён. Обновите пакет.');
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
