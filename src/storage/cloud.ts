import { groupSources, isWanted, type Entry } from './folder';
import {DISPLAY_NAMES_FILE,METADATA_MAX_BYTES,nameKey,readDisplayNames} from './display-names';
import {COVER_PACK_FILE} from './cover-pack';

/*
 * Словари из облака (Яндекс.Диск и Google Диск, публичная ссылка на папку).
 * Файлы один раз скачиваются в хранилище браузера (OPFS) и дальше читаются как обычные:
 * быстро, без сети, индекс строится так же, как для папки на диске.
 * Серверы Яндекса отдают данные браузеру с любого сайта (CORS: *) и умеют докачку по Range.
 * Google Диск: нужен бесплатный ключ API (Drive API v3), ограниченный по адресу сайта.
 */

const API = 'https://cloud-api.yandex.net/v1/disk/public/resources';
const GAPI = 'https://www.googleapis.com/drive/v3/files';
/** Ключ API Google Drive (публичный, ограничен по адресу сайта в Google Cloud Console). Можно переопределить в настройках облака. */
const GOOGLE_KEY = '';

function isOptionalMetadata(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name === COVER_PACK_FILE || name === DISPLAY_NAMES_FILE;
}
function allowsMetadata(path: string, size: number) {
  return !isOptionalMetadata(path) ||
    (!path.includes('/') && Number.isSafeInteger(size) && size >= 0 && size <= METADATA_MAX_BYTES);
}

export interface CloudItem {
  path: string; // относительно папки по ссылке, через /
  size: number;
  md5: string;
  modified: string;
  id?: string; // Google: идентификатор файла
}
export interface Progress {
  done: number; // скачано байт
  total: number; // нужно скачать байт
  file: string;
  fileNo: number;
  files: number;
  note?: string; // что сейчас не получается (повторная попытка), чтобы окно не казалось зависшим
}
interface Manifest {
  link: string;
  name: string;
  items: Record<string, CloudItem & { stored: string }>;
  /** Explicitly evicted paths. Keep metadata for restoration; never download these during ordinary sync. */
  excluded?: string[];
}

/** Запись в OPFS: createWritable (Chrome, Edge, Firefox) или рабочий поток с синхронным доступом (Safari и всё на iPhone). */
const hasWritable = () => typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype;
// createSyncAccessHandle виден только внутри воркера, из страницы его не проверить: если OPFS есть, а прямой записи нет (Safari), пишем через воркер
const hasSyncAccess = () => !!(navigator.storage && 'getDirectory' in navigator.storage && typeof Worker !== 'undefined');
const forceSync = () => { try { return localStorage.getItem('forcesync') === '1'; } catch { return false; } }; // для проверки запасного пути в Chrome
export const cloudSupported = () => !!(navigator.storage && 'getDirectory' in navigator.storage && (hasWritable() || hasSyncAccess()));
/** Для диагностики: что умеет этот браузер. */
export const cloudCapabilities = () => ({
  opfs: !!(navigator.storage && 'getDirectory' in navigator.storage),
  createWritable: hasWritable(),
  syncAccess: hasSyncAccess(),
});

/** Приёмник записи файла: одинаково работает поверх createWritable и поверх воркера. */
interface Sink {
  write(b: Blob): Promise<void>;
  reset(): Promise<void>; // начать файл заново
  close(): Promise<void>;
  abort(): Promise<void>;
}
async function openSink(fh: FileSystemFileHandle): Promise<Sink> {
  if (hasWritable() && !forceSync()) {
    const w = await (fh as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
    return {
      write: (b) => w.write(b),
      reset: async () => { await w.truncate(0); await w.seek(0); },
      close: () => w.close(),
      abort: () => w.abort(),
    };
  }
  const worker = new Worker(new URL('../worker/opfswriter.worker.ts', import.meta.url), { type: 'module' });
  let seq = 0, alive=true;
  const terminate=()=>{alive=false;worker.terminate();};
  const waiting = new Map<number, { ok: () => void; no: (e: Error) => void }>();
  worker.onmessage = (ev: MessageEvent<{ id: number; ok?: boolean; err?: string }>) => {
    const w = waiting.get(ev.data.id);
    if (!w) return;
    waiting.delete(ev.data.id);
    if (ev.data.err) w.no(new Error(ev.data.err)); else w.ok();
  };
  worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message || 'ошибка записи')); waiting.clear(); terminate(); };
  const call = (m: object, transfer: Transferable[] = []) =>
    new Promise<void>((ok, no) => { if(!alive){no(Error('OPFS writer has closed'));return;}const id = ++seq; waiting.set(id, { ok, no }); worker.postMessage({ ...m, id }, transfer); });
  try{await call({ t: 'open', file: fh });}catch(e){terminate();throw e;}
  return {
    write: async (b) => { const buf = await b.arrayBuffer(); await call({ t: 'write', buf }, [buf]); },
    reset: () => call({ t: 'reset' }),
    close: async () => { try { await call({ t: 'close' }); } finally { terminate(); } },
    abort: async () => { try { await call({ t: 'abort' }); } finally { terminate(); } },
  };
}

/**
 * Ссылка на папку Яндекс.Диска (disk.yandex.ru/d/XXXX, disk.360.yandex.ru, yadi.sk)
 * или Google Диска (drive.google.com/drive/folders/XXXX) → каноническая форма или null.
 */
export function normalizeLink(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (/^(disk(\.360)?\.yandex\.[a-z.]+|yadi\.sk)$/i.test(u.hostname)) {
    const m = u.pathname.match(/^\/([di])\/([\w-]+)/);
    return m ? `https://${u.hostname}/${m[1]}/${m[2]}` : null;
  }
  if (/^(drive|docs)\.google\.com$/i.test(u.hostname)) {
    const m = u.pathname.match(/\/folders\/([\w-]+)/) ?? ('?' + u.searchParams.toString()).match(/[?&]id=([\w-]+)/);
    return m ? `https://drive.google.com/drive/folders/${m[1]}` : null;
  }
  return null;
}
export const isGoogle = (link: string) => link.includes('drive.google.com');
const linkId = (link: string) => isGoogle(link) ? 'g_' + link.replace(/^.*\/folders\//, '') : link.replace(/^.*\/([di])\/([\w-]+).*$/, '$1_$2');

/* ---------- ключ Google ---------- */
export const googleKey = (): string => {
  try { return localStorage.getItem('gkey') || GOOGLE_KEY; } catch { return GOOGLE_KEY; }
};
export const setGoogleKey = (k: string) => { try { localStorage.setItem('gkey', k.trim()); } catch { /* ok */ } };
export const hasBuiltinGoogleKey = !!GOOGLE_KEY;

/* ---------- список файлов ---------- */
async function apiJson(url: string, signal?: AbortSignal): Promise<any> {
  const timeout = new AbortController();
  const cancel = () => timeout.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
  const timer=setTimeout(cancel,20000);
  try {
    const r=await fetch(url,{signal:timeout.signal,referrerPolicy:'no-referrer'});
    if (r.status === 404) throw new Error('Ссылка не найдена. Проверьте, что доступ по ссылке включён.');
    if (r.status === 429) throw new Error('Яндекс.Диск просит подождать (слишком много запросов). Повторите через минуту.');
    if (!r.ok) throw new Error('Яндекс.Диск ответил ошибкой ' + r.status);
    return await r.json();
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}

async function gJson(url: string, signal?: AbortSignal): Promise<any> {
  const r = await fetch(url, { signal, referrerPolicy: 'origin' });
  if (r.ok) return r.json();
  let reason = '';
  try { reason = (await r.json())?.error?.errors?.[0]?.reason ?? ''; } catch { /* без тела */ }
  if (r.status === 404) throw new Error('Папка не найдена или у неё закрыт доступ по ссылке («Все, у кого есть ссылка» → «Читатель»).');
  if (r.status === 400 && /keyInvalid/i.test(reason)) throw new Error('Ключ Google API не подходит. Проверьте, что он скопирован целиком.');
  if (r.status === 403 && /referer|ipRefererBlocked/i.test(reason)) throw new Error('Ключ Google API не разрешён для этого адреса сайта (настройте ограничения по сайтам).');
  if (r.status === 403 && /accessNotConfigured|SERVICE_DISABLED/i.test(reason)) throw new Error('В проекте Google Cloud не включён Google Drive API.');
  if (r.status === 403 && /rateLimit|quota/i.test(reason)) throw new Error('Google просит подождать (лимит запросов). Повторите позже.');
  throw new Error(`Google Диск ответил ошибкой ${r.status}${reason ? ' (' + reason + ')' : ''}`);
}

async function listGoogle(link: string, signal?: AbortSignal): Promise<{ name: string; items: CloudItem[] }> {
  const key = googleKey();
  if (!key) throw new Error('Для Google Диска нужен ключ API (см. настройки облака).');
  const rootId = link.replace(/^.*\/folders\//, '');
  const root = await gJson(`${GAPI}/${rootId}?fields=name,mimeType&supportsAllDrives=true&key=${encodeURIComponent(key)}`, signal);
  const items: CloudItem[] = [];
  const walk = async (id: string, rel: string): Promise<void> => {
    for (let token = ''; ; ) {
      const q = new URLSearchParams({
        q: `'${id}' in parents and trashed=false`,
        fields: 'nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime)',
        pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', key,
      });
      if (token) q.set('pageToken', token);
      const d = await gJson(`${GAPI}?${q}`, signal);
      for (const f of d.files ?? []) {
        const p = rel ? rel + '/' + f.name : f.name;
        if (f.mimeType === 'application/vnd.google-apps.folder') await walk(f.id, p);
        else if (isWanted(f.name) && allowsMetadata(p, Number(f.size))) items.push({ path: p, size: Number(f.size ?? 0), md5: f.md5Checksum ?? '', modified: f.modifiedTime ?? '', id: f.id });
      }
      token = d.nextPageToken ?? '';
      if (!token) break;
    }
  };
  if (root.mimeType !== 'application/vnd.google-apps.folder') throw new Error('Ссылка ведёт не на папку. Вставьте ссылку на папку со словарями.');
  await walk(rootId, '');
  return { name: root.name ?? '', items };
}

/** Все нужные файлы папки (рекурсивно); название папки. */
export async function listCloud(link: string, signal?: AbortSignal, progress?:(folders:number,files:number)=>void): Promise<{ name: string; items: CloudItem[] }> {
  if (isGoogle(link)) return listGoogle(link, signal);
  const items: CloudItem[] = [];
  let rootName = '';
  let folders=0;
  type Folder={path:string|null;rel:string};
  let queue:Folder[]=[{path:null,rel:''}];
  const walk = async ({path,rel}:Folder):Promise<Folder[]> => {
    const next:Folder[]=[];
    for (let offset=0;;) {
      if(signal?.aborted)throw new DOMException('Отменено','AbortError');
      const q = new URLSearchParams({public_key:link,limit:'200',offset:String(offset)});
      if(path)q.set('path',path);
      const d=await apiJson(`${API}?${q}`,signal);
      if(!path)rootName=d.name||'';
      if(d.type==='file'){
        const p=rel?rel+'/'+d.name:d.name;
        if(isWanted(d.name)&&allowsMetadata(p,d.size))items.push({path:p,size:d.size,md5:d.md5??'',modified:d.modified??''});
        break;
      }
      const list:any[]=d._embedded?.items??[];
      for(const it of list){
        const p=rel?rel+'/'+it.name:it.name;
        if(it.type==='dir')next.push({path:it.path,rel:p});
        else if(isWanted(it.name)&&allowsMetadata(p,it.size))items.push({path:p,size:it.size,md5:it.md5??'',modified:it.modified??''});
      }
      offset+=list.length;
      if(!list.length||offset>=(d._embedded?.total??list.length))break;
    }
    folders++;progress?.(folders,items.length);
    return next;
  };
  // Bounded parallel batches: no unbounded requests to the cloud provider.
  while(queue.length){
    const batch=queue.splice(0,4);
    const children=await Promise.all(batch.map(walk));
    queue.push(...children.flat());
  }
  items.sort((a,b)=>a.path.localeCompare(b.path));
  return { name: rootName, items };
}

/* ---------- хранилище (OPFS) ---------- */
async function dirFor(link: string, create = true): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  const cloud = await root.getDirectoryHandle('cloud', { create });
  return cloud.getDirectoryHandle(linkId(link), { create });
}
function parseManifest(raw:string):Manifest{
 const m=JSON.parse(raw) as Manifest;
 if(!m||typeof m.link!=='string'||!normalizeLink(m.link)||typeof m.name!=='string'||!m.items||typeof m.items!=='object'||Array.isArray(m.items)||m.excluded!==undefined&&(!Array.isArray(m.excluded)||m.excluded.some(x=>typeof x!=='string'))||Object.entries(m.items).some(([p,it])=>!validPath(p)||!validStored(it)))throw Error('Invalid cloud manifest');
 return m;
}
async function readManifest(dir: FileSystemDirectoryHandle): Promise<Manifest | null> {
 let problem:unknown;
 for(const name of ['manifest.json','manifest.previous.json']){
  try{
   const f=await (await dir.getFileHandle(name)).getFile();
   return parseManifest(await f.text());
  }catch(e){if(!(e instanceof DOMException&&e.name==='NotFoundError'))problem=e;}
 }
 if(problem){
  let hasPayload=false;for await(const h of dir.values())if(h.name!=='manifest.json'&&h.name!=='manifest.previous.json'){hasPayload=true;break;}
  if(hasPayload)throw Error('Cloud manifest could not be recovered; cached files were not changed.');
 }
 return null;
}
async function writeRaw(dir:FileSystemDirectoryHandle,name:string,raw:string){
 const w=await openSink(await dir.getFileHandle(name,{create:true}));
 try{await w.write(new Blob([raw]));}
 catch(e){try{await w.abort();}catch{/* closed */}throw e;}
 await w.close();
 const written=await (await dir.getFileHandle(name)).getFile();
 if(await written.text()!==raw)throw Error('Cloud manifest write verification failed');
}
async function writeManifest(dir: FileSystemDirectoryHandle, m: Manifest): Promise<void> {
 const raw=JSON.stringify(m);
 // createWritable commits atomically. The Safari sync-access writer truncates
 // first, so keep a verified previous manifest before replacing the primary.
 if(!hasWritable()||forceSync()){
  // Never overwrite the only valid fallback if the primary is already damaged.
  let previous:Manifest|undefined;
  try{previous=parseManifest(await (await (await dir.getFileHandle('manifest.json')).getFile()).text());}catch{/* missing or interrupted primary */}
  if(previous)await writeRaw(dir,'manifest.previous.json',JSON.stringify(previous));
  else {let fallback=false;try{parseManifest(await (await (await dir.getFileHandle('manifest.previous.json')).getFile()).text());fallback=true;}catch{/* first initialization */}
   if(!fallback)await writeRaw(dir,'manifest.previous.json',raw);}
 }
 await writeRaw(dir,'manifest.json',raw);
}
function storedName(path: string, n: number): string {
  let h = 2166136261; // FNV-1a: короткие имена файлов вместо длинных кириллических путей
  for (let i = 0; i < path.length; i++) h = Math.imul(h ^ path.charCodeAt(i), 16777619);
  return 'f' + (h >>> 0).toString(16) + '_' + n;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function downloadHref(link: string, item: CloudItem, signal?: AbortSignal): Promise<string> {
  if (isGoogle(link)) return `${GAPI}/${item.id}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(googleKey())}`;
  const q = new URLSearchParams({ public_key: link, path: '/' + item.path });
  return (await apiJson(`${API}/download?${q}`, signal)).href;
}

function effectiveExclusions(m:Manifest|null,remote:CloudItem[]):Set<string>{
 const excluded=new Set(m?.excluded??[]);if(!excluded.size)return excluded;
 const known=new Set([...Object.keys(m?.items??{}),...remote.map(it=>it.path)]);
 const entries=[...known].map(path=>({path,file:new File([],path.split('/').at(-1)!)}));
 const paths=new Map(entries.map(e=>[e.file,e.path]));
 const sources=groupSources(entries),owners=new Map<File,number>();
 const owned=(src:ReturnType<typeof groupSources>[number])=>new Set([src.main,...src.mdd,...Object.values(src.aux)]);
 for(const src of sources)for(const f of owned(src))owners.set(f,(owners.get(f)??0)+1);
 for(const src of sources)if(excluded.has(src.id))for(const f of owned(src))if(owners.get(f)===1)excluded.add(paths.get(f)!);
 return excluded;
}
/** Скачивает файл в OPFS потоком; при обрыве докачивает с места остановки (Range). */
async function fetchToFile(
  link: string, item: CloudItem, dir: FileSystemDirectoryHandle, stored: string,
  onBytes: (n: number) => void, onNote: (msg: string) => void, signal?: AbortSignal,
): Promise<void> {
  const w = await openSink(await dir.getFileHandle(stored, { create: true }));
  const metadata = isOptionalMetadata(item.path);
  let written = 0;
  const STALL = 20000;// столько ждём байтов, потом считаем соединение зависшим (Яндекс иногда «подвешивает» поток)
  try {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      // отдельная отмена на попытку: зависшее соединение обрываем и докачиваем с места остановки
      const att = new AbortController();
      const onOuter = () => att.abort();
      signal?.addEventListener('abort', onOuter, { once: true });
      let timer = setTimeout(() => att.abort(), STALL);
      let exceededMetadataSize = false;
      const bump = () => { clearTimeout(timer); timer = setTimeout(() => att.abort(), STALL); };
      try {
        const href = await downloadHref(link, item, att.signal);
        bump();
        // без Referer: Яндекс отдаёт 403 (а браузер показывает это как ошибку CORS), если запрос идёт с адреса github.io
        const policy:ReferrerPolicy=isGoogle(link)?'origin':'no-referrer';
        const res = await fetch(href, written ? { headers: { Range: `bytes=${written}-` }, signal: att.signal, referrerPolicy:policy } : { signal: att.signal, referrerPolicy:policy });
        bump();
        if (written && res.status !== 206) { // сервер не умеет докачку: начинаем файл заново
          await w.reset();
          onBytes(-written);
          written = 0;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const reader = res.body!.getReader();
        let buf: Uint8Array[] = [], bufLen = 0;
        const flush = async () => {
          if (!bufLen) return;
          await w.write(new Blob(buf as BlobPart[]));
          written += bufLen;
          onBytes(bufLen);
          buf = []; bufLen = 0;
        };
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            bump();
            if (metadata && written + bufLen + value.length > item.size) {
              exceededMetadataSize = true;
              throw new Error('Optional cloud metadata exceeded its listed size');
            }
            buf.push(value); bufLen += value.length;
            if (bufLen >= 4 << 20) await flush();
          }
        } finally {
          try {
            if (exceededMetadataSize) {
              att.abort();
              void reader.cancel().catch(()=>{});
            } else await flush(); // сохранить то, что успели получить, даже если поток оборвался
          } finally { reader.releaseLock(); }
        }
        if (item.size && written < item.size) throw new Error('поток оборвался раньше конца файла');
        break;
      } catch (e) {
        if (signal?.aborted || exceededMetadataSize) throw e;
        if (attempt >= 4) throw e;
        onNote(`${item.path.slice(item.path.lastIndexOf('/') + 1)}: ${att.signal.aborted ? 'нет ответа' : (e as Error).message || 'ошибка сети'}, повтор ${attempt + 1} из 4`);
        await sleep(1500 * Math.min(attempt + 1, 4));
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onOuter);
      }
    }
    if (written !== item.size) throw new Error(`размер файла не совпал (${written} из ${item.size})`);
    await w.close();
  } catch (e) {
    try { await w.abort(); } catch { /* уже закрыт */ }
    throw e;
  }
}

/** Что нужно скачать/удалить, чтобы локальная копия совпала с облаком. */
export async function cloudRevision(link:string):Promise<string>{
 let dir:FileSystemDirectoryHandle;try{dir=await dirFor(link,false);}catch(e){if(e instanceof DOMException&&e.name==='NotFoundError')return '';throw e;}
 const m=await readManifest(dir);return m?JSON.stringify(m):'';
}
export async function planSync(link: string, remote: { name: string; items: CloudItem[] }) {
  const remotePaths=new Set<string>();
  const items=remote.items.filter(it=>allowsMetadata(it.path,it.size));
  for(const it of items){if(!validPath(it.path)||!Number.isSafeInteger(it.size)||it.size<0||remotePaths.has(it.path))throw Error('Cloud contains an ambiguous or invalid file path. Cached files were not changed.');remotePaths.add(it.path);}
  const dir = await dirFor(link);
  const m = await readManifest(dir);
  if(m&&linkId(m.link)!==linkId(link))throw Error('Cloud library identity mismatch');
  const have = m?.items ?? {};
  const same = (a: CloudItem, b?: CloudItem) => !!b && a.size === b.size && a.md5 === b.md5 && a.modified === b.modified;
  const excluded=effectiveExclusions(m,items),todo:CloudItem[]=[];
  for(const it of items){
    if(excluded.has(it.path))continue;
    const cached=Object.hasOwn(have,it.path)?have[it.path]:undefined;
    if(same(it,cached)&&validStored(cached!)){try{if((await (await dir.getFileHandle(cached!.stored)).getFile()).size===it.size)continue;}catch{/* missing: fetch again */}}
    todo.push(it);
  }
  const gone = Object.keys(have).filter((p) => !excluded.has(p)&&!remotePaths.has(p));
  return { todo, gone, bytes: todo.reduce((s, it) => s + it.size, 0), manifest: m, remotePaths };
}

/** Приводит локальную копию в соответствие с облаком. Манифест обновляется атомарно по комплектам словарных файлов. */
export async function syncCloud(
  link: string, remote: { name: string; items: CloudItem[] }, onProgress: (p: Progress) => void, signal?: AbortSignal, revision?:string,
): Promise<{ path: string; message: string }[]> {
  return withCloudMutation(link,async()=>{
  if(revision!==undefined&&revision!==await cloudRevision(link))remote=await listCloud(link,signal);
  return syncCloudLocked(link,remote,onProgress,signal);
 });
}
async function syncCloudLocked(link:string,remote:{name:string;items:CloudItem[]},onProgress:(p:Progress)=>void,signal?:AbortSignal):Promise<{path:string;message:string}[]>{
  signal?.throwIfAborted();
  const dir = await dirFor(link);
  const plan = await planSync(link, remote);
  const m: Manifest = plan.manifest ?? { link, name: remote.name, items: Object.create(null) };
  m.items=Object.assign(Object.create(null),m.items);
  m.name = remote.name;
  if(!plan.manifest)await writeManifest(dir,m);
  const reserved=new Set<string>();
  for await(const h of dir.values())reserved.add(h.name);
  for(const item of Object.values(m.items))reserved.add(item.stored);
  // Connect the old and new owned components of each source. A source
  // transitions as a unit, including removed/added companions and aliases.
  // Shared loose resources remain independent (not offsets into article bodies).
  const {remotePaths}=plan;
  const pending=new Map(plan.todo.map(it=>[it.path,it]));
  const gone=new Set(plan.gone);
  const parent=new Map<string,string>();
  function root(p:string):string{let r=parent.get(p);if(!r){parent.set(p,p);return p;}while(r!==parent.get(r))r=parent.get(r)!;parent.set(p,r);return r;}
  function connect(paths:string[]){if(!paths.length)return;const first=root(paths[0]);for(const p of paths.slice(1))parent.set(root(p),first);}
  for(const paths of [Object.keys(m.items),[...remotePaths]]){
   const entries=paths.map(path=>({path,file:new File([],path.split('/').at(-1)!)})),byFile=new Map(entries.map(e=>[e.file,e.path]));
   for(const src of groupSources(entries))connect([src.main,...src.mdd,...Object.values(src.aux)].map(f=>byFile.get(f)!));
  }
  const groups=new Map<string,string[]>();
  for(const p of [...pending.keys(),...gone]){const k=root(p),g=groups.get(k)??[];g.push(p);groups.set(k,g);}
  const queue=[...groups.values()].sort((a,b)=>b.reduce((n,p)=>n+(pending.get(p)?.size??0),0)-a.reduce((n,p)=>n+(pending.get(p)?.size??0),0));
  let done=0,fileNo=0,last=0,note='';
  const total=plan.bytes,files=plan.todo.length;
  const report=(file:string,force=false)=>{const now=performance.now();if(force||now-last>120){last=now;onProgress({done,total,file,fileNo,files,note});}};
  await navigator.storage.persist?.().catch(()=>false);
  const failed:{path:string;message:string}[]=[];
  for(const group of queue){
   signal?.throwIfAborted();
   const staged=new Map<string,CloudItem&{stored:string}>();
   const attempted:string[]=[];
   const downloads=group.flatMap(p=>pending.has(p)?[pending.get(p)!]:[]);
   const discard=async()=>{for(const stored of attempted)try{await dir.removeEntry(stored);}catch{/* unreferenced staging file */}};
   const work=async()=>{while(downloads.length){
    signal?.throwIfAborted();const it=downloads.shift()!,prev=m.items[it.path];
    let version=prev?Number(prev.stored.split('_')[1])+1:0;if(!Number.isSafeInteger(version))version=0;
    let stored=storedName(it.path,version);while(reserved.has(stored))stored=storedName(it.path,++version);reserved.add(stored);attempted.push(stored);
    try{await fetchToFile(link,it,dir,stored,n=>{done+=n;note='';report(it.path);},msg=>{note=msg;report(it.path,true);},signal);staged.set(it.path,{...it,stored});fileNo++;report(it.path,true);}
    catch(e){if(signal?.aborted)throw e;failed.push({path:it.path,message:String(e)});}
   }};
   const outcomes=await Promise.allSettled([work(),work()]);
   const rejected=outcomes.find(r=>r.status==='rejected');
   if(rejected||signal?.aborted||group.some(p=>pending.has(p)&&!staged.has(p))){
    await discard();if(rejected?.status==='rejected')throw rejected.reason;signal?.throwIfAborted();
    for(const p of group)if(!failed.some(f=>f.path===p))failed.push({path:p,message:'Dictionary group update deferred; previous revision kept.'});
    continue;
   }
   const next:Manifest={...m,items:Object.assign(Object.create(null),m.items)};
   const garbage:string[]=[];
   for(const p of group){if(m.items[p])garbage.push(m.items[p].stored);if(gone.has(p))delete next.items[p];else next.items[p]=staged.get(p)!;}
   // Commit both verified snapshots before deleting any old components.
   // If writing fails the staging files must remain: primary may already
   // reference them, and recovery must be able to read either generation.
   await commitSelection(dir,next);m.items=next.items;
   const referenced=new Set(Object.values(m.items).map(it=>it.stored));
   for(const stored of garbage)if(!referenced.has(stored))try{await dir.removeEntry(stored);}catch{/* retained orphan */}
  }
  if(!queue.length)await commitSelection(dir,m);
  return failed;
}

/** Read-only discovery of existing caches when the saved link was lost.
 * Never creates directories, downloads, reads article bodies, or deletes data.
 * This only inspects the current origin's current storage container.
 */
export async function discoverCachedClouds():Promise<{link:string;name:string;files:number;bytes:number}[]> {
 const result:{link:string;name:string;files:number;bytes:number}[]=[];
 let root:FileSystemDirectoryHandle;
 try{root=await (await navigator.storage.getDirectory()).getDirectoryHandle('cloud');}catch{return result;}
 for await(const handle of root.values()){
  if(handle.kind!=='directory')continue;
  const dir=handle as FileSystemDirectoryHandle,m=await readManifest(dir).catch(()=>null);
  if(!m||typeof m.link!=='string'||typeof m.name!=='string'||!m.items||typeof m.items!=='object'||Array.isArray(m.items))continue;
  const link=normalizeLink(m.link);
  if(!link||linkId(link)!==handle.name)continue;
  let files=0,bytes=0;
  for(const [path,it] of Object.entries(m.items)){
   if(m.excluded?.includes(path))continue;
   if(!it||typeof it.stored!=='string'||!/^f[0-9a-f]+_[0-9]+$/i.test(it.stored)||!path||!Number.isSafeInteger(it.size)||it.size<0)continue;
   try{const file=await (await dir.getFileHandle(it.stored)).getFile();if(file.size!==it.size)continue;files++;bytes+=file.size;}catch{/* missing file */}
  }
  if(files||m.excluded?.length)result.push({link,name:m.name,files,bytes});
 }
 return result.sort((a,b)=>a.name.localeCompare(b.name));
}

/** Скачанные файлы как записи для загрузки словарей. null — ничего не скачано. */
export async function cloudEntries(link: string): Promise<{ name: string; entries: Entry[] } | null> {
  let dir: FileSystemDirectoryHandle;
  try { dir = await dirFor(link, false); } catch { return null; }
  const m = await readManifest(dir);
  if (!m) return null;
  const excluded=new Set(m.excluded??[]);
  const items = Object.entries(m.items).filter(([path,it])=>!excluded.has(path)&&validStored(it)&&allowsMetadata(path,it.size)), result: (Entry | undefined)[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(8, items.length) }, async () => {
    while (next < items.length) {
      const i = next++, [path, it] = items[i];
      try {
        const f = await (await dir.getFileHandle(it.stored)).getFile();
        if(f.size!==it.size)continue;
        const mt = Date.parse(it.modified) || f.lastModified;
        result[i] = { path, file: new File([f], path.slice(path.lastIndexOf('/') + 1), { lastModified: mt }) };
      } catch { /* файл пропал — пересинхронизация его скачает */ }
    }
  }));
  const entries = result.filter((e): e is Entry => e !== undefined);
  return entries.length ? { name: m.name, entries } : null;
}

export async function cloudSizeOnDisk(link: string): Promise<number> {
  const c = await cloudEntries(link);
  return c ? c.entries.reduce((s, e) => s + e.file.size, 0) : 0;
}


/* ---------- explicit local cache management ---------- */
const localMutations=new Map<string,Promise<unknown>>();
export const canManageCloud=()=>!!navigator.locks?.request;
async function withCloudMutation<T>(link:string,task:()=>Promise<T>):Promise<T>{
 const name='slovar-cloud:'+linkId(link);
 if(navigator.locks?.request)return navigator.locks.request(name,task);
 // Keep legacy downloads usable on browsers without Web Locks; destructive
 // management is disabled there because another tab cannot be excluded.
 const previous=localMutations.get(name)??Promise.resolve();
 const next=previous.catch(()=>{}).then(task);
 localMutations.set(name,next);
 try{return await next;}finally{if(localMutations.get(name)===next)localMutations.delete(name);}
}
function validPath(path:string):boolean{return !!path&&!path.includes(String.fromCharCode(0))&&!path.split('/').some(x=>!x||x==='.'||x==='..'||x.includes(String.fromCharCode(92)));}
function validStored(it:CloudItem&{stored:string}):boolean{
 return !!it&&typeof it.stored==='string'&&/^f[0-9a-f]+_[0-9]+$/i.test(it.stored)&&Number.isSafeInteger(it.size)&&it.size>=0;
}
export interface CloudStorageRow {id:string;folder:string;name:string;label?:string;format:string;paths:string[];bytes:number;expected:number;state:'downloaded'|'partial'|'removed'|'missing'}
export interface CloudStorageLibrary {link:string;name:string;rows:CloudStorageRow[];bytes:number;otherBytes:number;token:string}
async function inspectCloud(dir:FileSystemDirectoryHandle,m:Manifest):Promise<CloudStorageLibrary>{
 const excluded=new Set(m.excluded??[]),entries:Entry[]=[],actual=new Map<string,number>(),modified=new Map<string,number>(),pathOf=new Map<File,string>();
 const storedOwners=new Map<string,number>(),physicalSizes=new Map<string,number>();
 for(const [path,it] of Object.entries(m.items)){
  if(!validStored(it)||!validPath(path))continue;
  let file=new File([],path.slice(path.lastIndexOf('/')+1));
  storedOwners.set(it.stored,(storedOwners.get(it.stored)??0)+1);
  try{
   const f=await (await dir.getFileHandle(it.stored)).getFile();actual.set(path,f.size);modified.set(path,f.lastModified);physicalSizes.set(it.stored,f.size);
   if(path===DISPLAY_NAMES_FILE&&f.size===it.size&&f.size<=METADATA_MAX_BYTES)file=new File([f],path);
  }catch{/* missing */}
  entries.push({path,file});pathOf.set(file,path);
 }
 const labels=await readDisplayNames(entries);
 const sources=groupSources(entries),owned=(s:ReturnType<typeof groupSources>[number])=>[s.main,...s.mdd,...Object.values(s.aux)];
 const owners=new Map<string,number>();
 for(const src of sources)for(const f of new Set(owned(src))){const path=pathOf.get(f)!;owners.set(path,(owners.get(path)??0)+1);}
 const rows=sources.map(src=>{
  const paths=[...new Set(owned(src).map(f=>pathOf.get(f)!))].filter(p=>owners.get(p)===1&&storedOwners.get(m.items[p].stored)===1);
  const bytes=paths.reduce((sum,p)=>{return sum+(actual.get(p)??0);},0);
  const expected=paths.reduce((sum,p)=>sum+m.items[p].size,0);
  const mainExcluded=excluded.has(src.id);
  const has=(f:File|undefined)=>{const p=f&&pathOf.get(f);return !!p&&!excluded.has(p)&&actual.get(p)===m.items[p].size;};
  const mandatory=src.format!=='stardict'||(has(src.aux.idx??src.aux['idx.gz']??src.aux['idx.dz'])&&has(src.aux.dict??src.aux['dict.dz']));
  const allPresent=mandatory&&paths.length>0&&paths.includes(src.id)&&paths.every(p=>!excluded.has(p)&&actual.get(p)===m.items[p].size);
  const state:CloudStorageRow['state']=mainExcluded?'removed':allPresent?'downloaded':actual.has(src.id)?'partial':'missing';
  return {id:src.id,folder:src.folder,name:src.main.name,label:labels.get(nameKey(src.id)),format:src.format,paths,bytes,expected,state};
 });
 let bytes=0;
 // Include actual orphan files in the footprint, but never delete them by guessing ownership.
 for await(const h of dir.values())if(h.kind==='file'){try{bytes+=physicalSizes.get(h.name)??(await (h as FileSystemFileHandle).getFile()).size;}catch{/* changed */}}
 const assigned=rows.reduce((n,r)=>n+r.bytes,0);
 // Include physical state in the optimistic token: concurrent sync/deletion must invalidate the plan.
 const token=JSON.stringify([m,[...actual.entries()].sort(),[...modified.entries()].sort()]);
 return {link:m.link,name:m.name,rows,bytes,otherBytes:Math.max(0,bytes-assigned),token};
}
export async function inspectCloudStorage(onError?:(name:string)=>void):Promise<CloudStorageLibrary[]>{
 const result:CloudStorageLibrary[]=[];
 let root:FileSystemDirectoryHandle;
 try{root=await (await navigator.storage.getDirectory()).getDirectoryHandle('cloud');}catch{return result;}
 for await(const h of root.values()){
  if(h.kind!=='directory')continue;
  try{const dir=h as FileSystemDirectoryHandle,m=await readManifest(dir);
   if(!m||normalizeLink(m.link)!==m.link||linkId(m.link)!==h.name)continue;
   result.push(await inspectCloud(dir,m));
  }catch{onError?.(h.name);}
 }
 return result.sort((a,b)=>a.name.localeCompare(b.name));
}
async function commitSelection(dir:FileSystemDirectoryHandle,m:Manifest){
 await writeManifest(dir,m);
 // Both snapshots retain the explicit selection, even if a future interrupted
 // write leaves the primary unreadable. Do this before deleting file data.
 if(!hasWritable()||forceSync())await writeRaw(dir,'manifest.previous.json',JSON.stringify(m));
}
export async function changeCloudStorage(link:string,token:string,ids:string[],action:'remove'|'restore'){
 if(!canManageCloud())throw Error('Для безопасного изменения требуется поддержка Web Locks.');
 return withCloudMutation(link,async()=>{
  const dir=await dirFor(link,false),m=await readManifest(dir);
  if(!m||m.link!==link)throw Error('Библиотека изменилась.');
  const current=await inspectCloud(dir,m);
  if(token!==current.token)throw Error('Библиотека изменилась. Обновите список и повторите.');
  const selected=new Set(ids),rows=current.rows.filter(r=>selected.has(r.id));
  if(!rows.length||rows.length!==selected.size||rows.some(r=>!r.paths.includes(r.id)))throw Error('Не удалось однозначно определить файлы словаря.');
  const paths=[...new Set(rows.flatMap(r=>r.paths))],excluded=new Set(m.excluded??[]);
  if(action==='restore'){
   for(const p of paths)excluded.delete(p);
   m.excluded=[...excluded];await commitSelection(dir,m);
   return {freed:0,failed:[] as string[]};
  }
  // Persist the user's intent BEFORE touching files. If removal is interrupted,
  // the dictionary remains excluded and the operation can be safely retried.
  for(const p of paths)excluded.add(p);
  m.excluded=[...excluded];await commitSelection(dir,m);
  let freed=0;const failed:string[]=[];
  for(const p of paths){
   const item=m.items[p];
   try{
    const f=await (await dir.getFileHandle(item.stored)).getFile();
    await dir.removeEntry(item.stored,{recursive:false});freed+=f.size;
   }catch(e){if(!(e instanceof DOMException&&e.name==='NotFoundError'))failed.push(p);}
  }
  return {freed,failed};
 });
}
