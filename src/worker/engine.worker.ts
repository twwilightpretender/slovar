import {attachFiles} from '../storage/desktop-files';
import {lev} from './fuzzy-distance';
import {inspectDictionary} from './diagnostics';
import {gdosHeading} from '../core/gdos';
import {isGrandRobert,type TableauIndex} from '../core/robert-tableaux';
import {buildOxford} from './oxford-collocations';
import {buildRey} from './rey';
import {dsl} from '../readers/dsl';
import {isBbi,isActivator,isRey,isOxford,type LexResult} from '../core/renaissance';
import {buildLexIndex} from './renaissance';
import {buildTableaux} from './robert-tableaux';
import { orderedArticles } from './article-order';
import { SourceBrowse } from './source-browse';
import { buildSearchRegex, parseTerms, plainFast } from '../core/fold';
import { key, spelling } from '../core/normalize';
import type { ArticlePart, DictStatus, FtHit, FtSnippet, Hit, Req, Res, Source, ThematicEntry } from '../core/protocol';
import { isThematicSource, thematicStyle } from '../core/thematic-source';
import { dornseiffCatalog, searchDornseiff, openDornseiff, type DornseiffCatalog } from './dornseiff';
import { FORMATS } from '../readers/registry';
import { NameIndex, mimeOf, type Resource } from '../readers/resources';
import type { Reader } from '../readers/types';
import { buildThematicIndex, findThematicMentions } from './thematic';

const post = (m: Res) => (self as unknown as { postMessage(m: Res): void }).postMessage(m);

/* ---------- кэш индексов (IndexedDB) ---------- */
const VERSION = 5; // менять при изменении формата кэша читалок
let dbp: Promise<IDBDatabase> | null = null; // одно соединение на всё время работы
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('slovar-index', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('idx');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; no(r.error); };
  }));
}
async function cacheClear(): Promise<void> {
  try { (await db()).close(); } catch { /* базы ещё не было */ }
  try { (await mdb()).close(); } catch { /* базы ещё не было */ }
  dbp = null;
  mdbp = null;
  for (const name of ['slovar-index', 'slovar-merged']) {
    await new Promise<void>((ok) => {
      const r = indexedDB.deleteDatabase(name);
      r.onsuccess = r.onerror = r.onblocked = () => ok();
    });
  }
}

/*
 * Заголовки словаря (миллионы строк) хранятся в кэше одной длинной строкой: IndexedDB копирует такую строку
 * почти мгновенно, а массив из миллионов отдельных строк — секунды.
 */
const SEP = '\u0001';
type CacheRec = { sig: string; v: number; cache: unknown };
type WithHw = { headwords?: string[]; headwordsJ?: string; hwn?: number };
function packCache(rec: CacheRec): CacheRec {
  const c = rec.cache as WithHw | null;
  if (c && Array.isArray(c.headwords) && c.headwords.length > 1000 && !c.headwords.some((h) => h.includes(SEP))) {
    const { headwords, ...rest } = c;
    return { ...rec, cache: { ...rest, headwordsJ: headwords.join(SEP), hwn: headwords.length } };
  }
  return rec;
}
function unpackCache(rec: CacheRec): { rec: CacheRec; packed: boolean } {
  const c = rec.cache as WithHw | null;
  if (c && typeof c.headwordsJ === 'string') {
    const { headwordsJ, hwn, ...rest } = c;
    const headwords = headwordsJ.split(SEP);
    if (headwords.length === hwn) return { rec: { ...rec, cache: { ...rest, headwords } }, packed: true };
    return { rec: { sig: '', v: -1, cache: undefined }, packed: true }; // повреждённая запись: пересоберём
  }
  return { rec, packed: false };
}

async function cacheGet(id: string): Promise<{ rec: CacheRec; packed: boolean } | undefined> {
  try {
    const d = await db();
    const rec: CacheRec | undefined = await new Promise((ok) => {
      const r = d.transaction('idx').objectStore('idx').get(id);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(undefined);
    });
    return rec ? unpackCache(rec) : undefined;
  } catch {
    return undefined;
  }
}
async function cachePut(id: string, val: CacheRec): Promise<void> {
  try {
    const d = await db();
    const rec = packCache(val);
    await new Promise<void>((ok) => {
      const tx = d.transaction('idx', 'readwrite');
      tx.objectStore('idx').put(rec, id);
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
      tx.onabort = () => ok();
    });
  } catch {
    /* кэш необязателен */
  }
}

/* ---------- кэш готового общего индекса ---------- */
const MERGED_VERSION = 3; // менять при изменении нормализации ключей (core/normalize.ts) или формата этого кэша
interface MergedArrays { o: Uint32Array; d: Uint16Array; e: Uint32Array; c: Uint32Array }
interface Merged extends MergedArrays { k: string }
interface ReadyMerged extends MergedArrays { keys: string[] }
interface MergedManifest { version: 1; sig: string; total: number; chunk: number }
const MERGED_CHUNK = 250_000;
let mdbp: Promise<IDBDatabase> | null = null;
function mdb(): Promise<IDBDatabase> {
  return (mdbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('slovar-merged', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('m');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { mdbp = null; no(r.error); };
  }));
}
function validMerged(m: Merged | undefined, count: number): m is Merged {
  return !!m && typeof m.k === 'string' && m.o instanceof Uint32Array && m.d instanceof Uint16Array &&
    m.e instanceof Uint32Array && m.c instanceof Uint32Array &&
    m.o.length === count && m.d.length === count && m.e.length === count && m.c.length === count;
}
async function mergedGet(sig: string, count: number): Promise<ReadyMerged | null> {
  try {
    const d = await mdb();
    // Read the signature, manifest and every chunk in the same snapshot.
    return await new Promise<ReadyMerged | null>((ok) => {
      const tx = d.transaction('m'), store = tx.objectStore('m');
      tx.onerror = tx.onabort = () => ok(null);
      const manifest = store.get('manifest');
      manifest.onsuccess = () => {
        const m = manifest.result as MergedManifest | undefined;
        if (!m || m.sig !== sig) {
          // Existing v2 caches are still readable: no forced reindex on update.
          const legacySig = store.get('sig');
          legacySig.onsuccess = () => {
            if (legacySig.result !== sig) { ok(null); return; }
            const legacy = store.get('data');
            legacy.onsuccess = () => {
              const data = legacy.result as Merged | undefined;
              if (!validMerged(data, count)) { ok(null); return; }
              const keys = count ? data.k.split(SEP) : [];
              ok(keys.length === count ? { keys, o: data.o, d: data.d, e: data.e, c: data.c } : null);
            };
          };
          return;
        }
        if (m.version !== 1 || m.total !== count || m.chunk !== MERGED_CHUNK) { ok(null); return; }
        let data: ReadyMerged;
        try {
          data = { keys: new Array<string>(count), o: new Uint32Array(count), d: new Uint16Array(count), e: new Uint32Array(count), c: new Uint32Array(count) };
        } catch { ok(null); return; }
        let start = 0, index = 0;
        const next = () => {
          if (start === count) { ok(data); return; }
          const end = Math.min(start + MERGED_CHUNK, count);
          const req = store.get('data:' + index++);
          req.onsuccess = () => {
            try {
              const part = req.result as Merged | undefined;
              if (!validMerged(part, end - start)) { ok(null); return; }
              const keys = part.k.split(SEP);
              if (keys.length !== end - start) { ok(null); return; }
              for (let i = 0; i < keys.length; i++) data.keys[start + i] = keys[i];
              data.o.set(part.o, start); data.d.set(part.d, start); data.e.set(part.e, start); data.c.set(part.c, start);
              start = end; next();
            } catch { ok(null); }
          };
        };
        next();
      };
    });
  } catch {
    return null;
  }
}
async function mergedPut(sig: string, data: ReadyMerged): Promise<void> {
  try {
    const d = await mdb();
    await new Promise<void>((ok) => {
      // Only the disposable merged-index cache is replaced. IndexedDB commits
      // every chunk and the marker together, or preserves the previous cache.
      const tx = d.transaction('m', 'readwrite'), store = tx.objectStore('m');
      tx.oncomplete = tx.onabort = () => ok();
      tx.onerror = () => { /* default action aborts the transaction */ };
      let start = 0, index = 0;
      const next = () => {
        try {
          if (start === data.keys.length) {
            store.put({ version: 1, sig, total: start, chunk: MERGED_CHUNK } satisfies MergedManifest, 'manifest');
            store.put(sig, 'sig');
            return;
          }
          const end = Math.min(start + MERGED_CHUNK, data.keys.length);
          const keys = data.keys.slice(start, end);
          if (keys.some(k => k.includes(SEP))) { tx.abort(); return; }
          const part: Merged = {
            k: keys.join(SEP), o: data.o.slice(start, end), d: data.d.slice(start, end),
            e: data.e.slice(start, end), c: data.c.slice(start, end),
          };
          // Await each IDB request via its event before allocating the next
          // chunk. This yields the worker to searches between chunks.
          const req = store.put(part, 'data:' + index++);
          start = end;
          req.onsuccess = next;
        } catch { try { tx.abort(); } catch { ok(); } }
      };
      store.clear().onsuccess = next;
    });
  } catch {
    /* кэш необязателен */
  }
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
async function indexFileDigest(f: Blob): Promise<string> {
  const block = 4 * 1024 * 1024, parts: string[] = [];
  for (let i = 0; i < f.size; i += block)
    parts.push(hex(await crypto.subtle.digest('SHA-256', await f.slice(i, i + block).arrayBuffer())));
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.size + ':' + parts.join(''))));
}
async function sourceSignature(src: Source): Promise<string | undefined> {
  const metadata = src.main.size + ':' + src.main.lastModified;
  if (src.format !== 'stardict') {
    try {
      if(!crypto.subtle)return undefined;
      // MDX offsets depend on its header, key blocks and record-block table.
      // Other formats may contain offsets throughout the file.
      let data:Blob=src.main;
      if(src.format==='mdx'&&!/gdos|green.*dictionary.*slang/i.test(src.main.name)){
        const f=src.main,u32=async(at:number)=>new DataView(await f.slice(at,at+4).arrayBuffer()).getUint32(0);
        const u64=(d:DataView,p:number)=>d.getUint32(p)*4294967296+d.getUint32(p+4);
        const start=8+await u32(0),kh=new DataView(await f.slice(start,start+40).arrayBuffer());
        const records=start+44+u64(kh,24)+u64(kh,32);
        if(!Number.isSafeInteger(records)||records+32>f.size)return undefined;
        const rh=new DataView(await f.slice(records,records+32).arrayBuffer()),end=records+32+u64(rh,16);
        if(!Number.isSafeInteger(end)||end>f.size)return undefined;
        data=f.slice(0,end);
      }
      return 'content3:'+metadata+':'+await indexFileDigest(data);
    }catch{return undefined;}
  }
  const indexFiles = [['ifo', src.main], ['idx', src.aux['idx'] ?? src.aux['idx.gz'] ?? src.aux['idx.dz']],
    ['syn', src.aux['syn'] ?? src.aux['syn.dz'] ?? src.aux['syn.gz']]] as const;
  try {
    if (!crypto.subtle) return undefined;
    const signatures = await Promise.all(indexFiles.map(async ([name, f]) => [name, f ? await indexFileDigest(f) : null]));
    const body = src.aux['dict'] ?? src.aux['dict.dz'];
    return 'sd2:' + JSON.stringify([signatures, body ? [body.size, body.lastModified] : null]);
  } catch { return undefined; } // no reliable signature: open without either cache
}
/** Source content signatures invalidate both levels of index cache. */
function mergedSig(): string {
  return MERGED_VERSION + '|' + VERSION + '|' + dicts.map(d => d.src.id + ':' + (d.sig ?? (d.src.main.size + ':' + d.src.main.lastModified)) + ':' + (d.reader ? d.reader.headwords.length : 'x')).join('|');
}

/* ---------- состояние ---------- */
interface Loaded {
  src: Source;
  reader: Reader | null;
  sig?: string;
}
let dicts: Loaded[] = [];
let K: string[] = []; // ключ каждой записи
let D: Uint16Array = new Uint16Array(0); // словарь записи
let E: Uint32Array = new Uint32Array(0); // номер записи в словаре
let order: Uint32Array = new Uint32Array(0); // записи по возрастанию ключа
let C: Uint32Array = new Uint32Array(0); // у формы слова (синоним StarDict) — запись главного заголовка, у остальных — своя

let loadSeq = 0;
let thematicGeneration: number | undefined;
const oxfordIndexes=new Map<string,ReturnType<typeof buildOxford>>();
const reyIndexes=new Map<string,ReturnType<typeof buildRey>>();
const legendIndexes=new Map<string,Promise<LexResult>>();
const lexIndexes=new Map<string,ReturnType<typeof buildLexIndex>>();
const robertIndexes=new Map<string,Promise<TableauIndex>>();
const thematicIndexes = new Map<string, ReturnType<typeof buildThematicIndex>>();
const dornseiffCatalogs=new Map<string,DornseiffCatalog|undefined>();
async function load(id: number, sources: Source[]) {
  if(import.meta.env?.MODE==='desktop')attachFiles(sources);
  const t0 = performance.now();
  const mine = ++loadSeq;
  thematicGeneration = undefined;
  // Reader ordinals belong to this load. Release the previous index before
  // opening replacement readers, and keep lookup unavailable until it is ready.
  K = [];
  D = new Uint16Array(0);
  E = C = order = new Uint32Array(0);
  thematicIndexes.clear();
  robertIndexes.clear();
  lexIndexes.clear();reyIndexes.clear();legendIndexes.clear();oxfordIndexes.clear();
  dornseiffCatalogs.clear();
  dicts = sources.map((src) => ({ src, reader: null }));
  redirectCache.clear();
  searchCache.clear();
  looseIdx.clear();
  articleOrders.clear();
  browseIndexes.clear();
  const st = (idx: number, status: DictStatus) => {
    if (mine === loadSeq) post({ t: 'dict', idx, status });
  };
  sources.forEach((_, i) => st(i, { s: 'queued' }));

  const repack: { id: string; rec: CacheRec }[] = []; // кэши старого формата (массив строк): перепишем быстрым форматом после загрузки
  const openOne = async (i: number) => {
    const src = sources[i];
    const fmt = FORMATS[src.format];
    if (!fmt) {
      st(i, { s: 'skipped', reason: src.format === 'bgl' ? 'BGL пока не читается — переведите в DSL' : 'формат ' + src.format.toUpperCase() + ' не поддерживается' });
      return;
    }
    const t1 = performance.now();
    try {
      const sig = await sourceSignature(src);
      if (mine !== loadSeq) return;
      dicts[i].sig = sig;
      const hit = sig === undefined ? undefined : await cacheGet(src.id);
      if (mine !== loadSeq) return;
      const ok = hit && hit.rec.sig === sig && hit.rec.v === VERSION;
      const cached = ok ? hit.rec.cache : undefined;
      st(i, { s: 'indexing', done: 0, total: 1 });
      let last = 0;
      const { reader, cache } = await fmt.open(src, cached, (d, t) => {
        const now = performance.now();
        if (now - last > 120) {
          last = now;
          st(i, { s: 'indexing', done: d, total: t });
        }
      });
      if (mine !== loadSeq) return;
      if (sig !== undefined) {
        if (!cached || (reader.hiddenEntries && cache!==cached)) await cachePut(src.id, { sig, v: VERSION, cache });
        else if (!hit!.packed && reader.headwords.length > 1000) repack.push({ id: src.id, rec: { sig, v: VERSION, cache } });
      }
      if (mine !== loadSeq) return;
      dicts[i].reader = reader;
      st(i, {
        s: 'ready',
        count: reader.hiddenEntries?reader.headwords.length-reader.hiddenEntries.reduce((a,b)=>a+b,0):reader.headwords.length,
        fromCache: !!cached,
        ms: Math.round(performance.now() - t1),
        title: reader.title,
        lang: reader.lang,
      });
    } catch (e) {
      st(i, { s: 'error', reason: e instanceof Error ? e.message : String(e) });
    }
  };
  // несколько словарей открываются одновременно: чтение кэшей и файлов перекрываются
  let nextDict = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (mine === loadSeq && nextDict < sources.length) await openOne(nextDict++);
  }));
  if (mine !== loadSeq) throw new Error('Список словарей изменился.');
  const tReaders = performance.now() - t0;

  // готовый общий индекс: если словари не менялись, нормализация и сортировка миллионов ключей не нужны
  const sig = mergedSig();
  const tm = performance.now();
  const count = dicts.reduce((sum, d) => sum + (d.reader?.headwords.length ?? 0), 0);
  const cacheable = dicts.every(d => !d.reader || d.sig !== undefined);
  const m = cacheable ? await mergedGet(sig, count) : null;
  if (mine !== loadSeq) throw new Error('Список словарей изменился.');
  let phases: { keys: number; sort: number; merged?: number };
  let fresh = false;
  if (m) {
    K = m.keys; D = m.d; E = m.e; C = m.c; order = m.o;
    phases = { keys: 0, sort: 0, merged: Math.round(performance.now() - tm) };
  } else { phases = buildIndex(); fresh = true; }
  thematicGeneration = id;
  post({ t: 'loaded', id, total: K.length, ms: Math.round(performance.now() - t0), phases: { readers: Math.round(tReaders), ...phases } });

  // сохраняем то, что пересчитано, уже после показа результата (один раз)
  setTimeout(async () => {
    if (mine !== loadSeq) return; // тем временем началась новая загрузка
    if (fresh && cacheable) await mergedPut(sig, { keys: K, o: order, d: D, e: E, c: C });
    for (const r of repack) {
      if (mine !== loadSeq) return;
      await cachePut(r.id, r.rec);
    }
  }, 50);
}

function buildIndex(): { keys: number; sort: number } {
  const t0 = performance.now();
  const total = dicts.reduce((s, d) => s + (d.reader?.headwords.length ?? 0), 0);
  K = new Array<string>(total);
  D = new Uint16Array(total);
  E = new Uint32Array(total);
  C = new Uint32Array(total);
  let n = 0;
  dicts.forEach((d, di) => {
    const hw = d.reader?.headwords;
    if (!hw) return;
    const canon = d.reader!.canon, base = n;
    for (let i = 0; i < hw.length; i++, n++) {
      K[n] = key(hw[i]);
      D[n] = di;
      E[n] = i;
      C[n] = canon ? base + canon[i] : n;
    }
  });
  const t1 = performance.now();
  order = new Uint32Array(total);
  for (let i = 0; i < total; i++) order[i] = i;
  order.sort((a, b) => (K[a] < K[b] ? -1 : K[a] > K[b] ? 1 : a - b));
  return { keys: Math.round(t1 - t0), sort: Math.round(performance.now() - t1) };
}

/* ---------- поиск ---------- */
function lowerBound(k: string): number {
  let lo = 0,
    hi = order.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (K[order[m]] < k) lo = m + 1;
    else hi = m;
  }
  return lo;
}

const hiddenEntry=(di:number,i:number)=>!!dicts[di].reader?.hiddenEntries?.[i];
const hiddenOrdinal=(o:number)=>hiddenEntry(D[o],E[o]);
function displayHeading(di:number,i:number,html:string){return hiddenEntry(di,i)?gdosHeading(html)??dicts[di].reader!.headwords[i]:dicts[di].reader!.headwords[i];}
function headword(o: number): string {
  return dicts[D[o]].reader!.headwords[E[o]];
}

/** Записи с общим префиксом ключа; одинаковые заголовки (без учёта регистра) склеиваются. */
function collect(prefix: string, enabled: boolean[], limit: number): Hit[] {
  const byH = new Map<string, Hit>();
  let seen = 0;
  for (let p = lowerBound(prefix); p < order.length && seen < 1500; p++) {
    const o = order[p];
    if (!K[o].startsWith(prefix)) break;
    if (!enabled[D[o]] || hiddenOrdinal(o)) continue;
    const c = C[o];
    // форма слова (êtes → être) в списках не показывается, но при точном вводе ведёт на главное слово
    if (c !== o && (K[o] !== prefix || K[c] === K[o])) continue;
    seen++;
    const h = headword(c),
      lk = h.toLowerCase(),
      form = c !== o ? headword(o) : undefined;
    const hit = byH.get(lk);
    if (hit) {
      if (!hit.dicts.includes(D[o])) hit.dicts.push(D[o]);
      if (form && !hit.form && hit.k !== prefix) { hit.form = form; hit.mk = K[o]; }
    } else if (byH.size < limit) byH.set(lk, { h, k: K[c], dicts: [D[o]], form, mk: K[o] });
  }
  return [...byH.values()];
}

/** Все заголовки с ровно этим ключом. */
function hitsForKey(kk: string, enabled: boolean[]): Hit[] {
  const byH = new Map<string, Hit>();
  for (let p = lowerBound(kk); p < order.length && K[order[p]] === kk; p++) {
    const o = order[p];
    if (!enabled[D[o]] || hiddenOrdinal(o)) continue;
    const c = C[o];
    if (c !== o && K[c] === kk) continue; // «форма» того же слова — лишнее повторение
    const h = headword(c),
      lk = h.toLowerCase(),
      form = c !== o ? headword(o) : undefined;
    const hit = byH.get(lk);
    if (hit) {
      if (!hit.dicts.includes(D[o])) hit.dicts.push(D[o]);
    } else byH.set(lk, { h, k: K[c], dicts: [D[o]], form, mk: kk });
  }
  return [...byH.values()];
}

/** У найденных по форме слова (être ← êtes) в точках показываем все словари, где есть главное слово. */
function withAllDicts(items: Hit[], enabled: boolean[]): Hit[] {
  for (const it of items) {
    if (!it.form) continue;
    const real = hitsForKey(it.k, enabled).find((x) => x.h.toLowerCase() === it.h.toLowerCase());
    if (real) for (const d of real.dicts) if (!it.dicts.includes(d)) it.dicts.push(d);
  }
  return items;
}

const rich = (h: string) => /[^\x00-\x7f]/.test(h);
const shout = (h: string) => h === h.toUpperCase() && h !== h.toLowerCase();
/**
 * Варианты, набранные ЗАГЛАВНЫМИ («EPANOUIR», «CONTREPIED»), — то же слово, что «épanouir», «contre-pied»:
 * склеиваем их с обычным вариантом. Обычные слова с одним ключом (affaire/affairé, côte/côté) остаются разными.
 */
function mergeVariants(hits: Hit[]): Hit[] {
  const groups = new Map<string, Hit[]>();
  for (const h of hits) {
    const g = groups.get(h.k);
    if (g) g.push(h); else groups.set(h.k, [h]);
  }
  const out: Hit[] = [];
  for (const g of groups.values()) {
    const base = g.filter((h) => !shout(h.h));
    if (!base.length || base.length === g.length) { out.push(...g); continue; }
    const target = base.find((h) => rich(h.h)) ?? base[0];
    for (const h of g) if (shout(h.h)) for (const d of h.dicts) if (!target.dicts.includes(d)) target.dicts.push(d);
    out.push(...base);
  }
  return out;
}

/** Чем в большем числе словарей есть слово, тем оно вероятнее; необходимое добавление букв и опечатки штрафуются. */
function score(base: number, pop: number): number {
  return base - 0.3 * Math.min(pop, 5);
}

/** MDX хранит формы слов как записи «@@@LINK=главное слово»: при точном вводе разворачиваем их, как синонимы StarDict. */
// Only cache the redirect target (or a confirmed ordinary entry), never article HTML.
const redirectCache = new Map<string, string | null>();
const REDIRECT_CACHE_LIMIT = 8192;
async function addRedirects(items: Hit[], used: string, enabled: boolean[], stale: () => boolean) {
  let reads = 0;
  let complete = true;
  for (let p = lowerBound(used); p < order.length && K[order[p]] === used && reads < 24; p++) {
    const o = order[p], di = D[o];
    if (!enabled[di] || hiddenOrdinal(o) || dicts[di].src.format !== 'mdx') continue;
    reads++;
    const cacheKey = di + ':' + E[o];
    let target = redirectCache.get(cacheKey);
    if (target === undefined) {
      let html: string;
      try { html = await dicts[di].reader!.read(E[o]); } catch {
        if (stale()) return false;
        complete = false;
        continue;
      }
      if (stale()) return false;
      target = /^@@@LINK=(.+)/.exec(html.trim())?.[1].trim() ?? null;
      if (target === null || target.length <= 512) {
        redirectCache.set(cacheKey, target);
        if (redirectCache.size > REDIRECT_CACHE_LIMIT) redirectCache.delete(redirectCache.keys().next().value!);
      }
    } else {
      redirectCache.delete(cacheKey); redirectCache.set(cacheKey, target);
    }
    if (!target) continue;
    const tk = key(target);
    if (!tk || tk === used) continue;
    if(dicts[di].reader?.hiddenEntries){
      let internal=false;for(let p=lowerBound(tk);p<order.length&&K[order[p]]===tk;p++){const o=order[p];if(D[o]===di&&headword(o)===target&&hiddenOrdinal(o)){internal=true;break;}}
      if(internal)continue;
    }
    const lk = target.toLowerCase();
    const hit = items.find((x) => x.h.toLowerCase() === lk);
    if (hit) { if (!hit.dicts.includes(di)) hit.dicts.push(di); if (!hit.form && hit.k !== used) { hit.form = headword(o); hit.mk = used; } }
    else items.push({ h: target, k: tk, dicts: [di], form: headword(o), mk: used });
  }
  return complete;
}

function coverageLookup(m:Extract<Req,{t:'coverage'}>){
 if(m.generation!==thematicGeneration)throw Error('Dictionary index changed');
 if(!m.words.length||m.words.length>256||!m.sourceIds.length||m.sourceIds.length>128||new Set(m.sourceIds).size!==m.sourceIds.length)throw Error('Invalid coverage batch');
 const columns=new Map<number,number>();
 const ids=new Map(dicts.map((d,i)=>[d.src.id,i]));
 m.sourceIds.forEach((id,i)=>{const di=ids.get(id);if(di===undefined||!dicts[di].reader)throw Error('Dictionary unavailable');columns.set(di,i);});
 const n=m.sourceIds.length,matches=new Uint8Array(m.words.length*n),headings=m.detail?Array<string>(m.words.length*n).fill(''):undefined;
 for(const [i,row] of m.words.entries()){
  if(typeof row.word!=='string'||row.word.length>512||row.lemmas&&(!Array.isArray(row.lemmas)||row.lemmas.length>32||row.lemmas.some(x=>typeof x!=='string'||x.length>512)))throw Error('Invalid coverage word');
  const lookup=(word:string,lemma:boolean)=>{
   const k=key(word),want=spelling(word);if(!k)return;
   for(let p=lowerBound(k);p<order.length&&K[order[p]]===k;p++){
    const o=order[p],col=columns.get(D[o]);if(col===undefined||hiddenOrdinal(o))continue;
    const h=headword(o),exact=spelling(h)===want;
    if(lemma&&!exact)continue;
    const code=lemma?1:exact?3:2,idx=i*n+col;
    if(code>matches[idx]){matches[idx]=code;if(headings)headings[idx]=h;}
   }
  };
  lookup(row.word,false);
  for(const lemma of row.lemmas??[])if(spelling(lemma)!==spelling(row.word))lookup(lemma,true);
 }
 return {matches,headings};
}
let searchEpoch=0;
type SearchResult = { items: Hit[]; fuzzy: boolean };
const searchCache = new Map<string, SearchResult>();
const SEARCH_CACHE_LIMIT = 128;
const emptySearch = (): SearchResult => ({ items: [], fuzzy: false });

async function search(q: string, enabled: boolean[], stale: () => boolean): Promise<SearchResult> {
  if (thematicGeneration === undefined) return emptySearch();
  const k = key(q);
  if (!k) return emptySearch();
  // l'opportunité → opportunité: сразу, если апостроф был; без апострофа («lopportunite») — только если иначе ничего не нашлось
  const ap = /^\s*(qu|[ldsjmtnc])['’‘`]/i.exec(q);
  const elided = ap ? k.slice(ap[1].length) : k.replace(/^(l|d|s|j|m|t|n|c|qu)(?=[a-z]{3})/, '');
  const cacheKey = k.length <= 256 && dicts.length <= 512
    ? (ap?.[1].length ?? 0) + ':' + k + ':' + dicts.map((_, di) => enabled[di] ? '1' : '0').join('')
    : undefined;
  if (cacheKey !== undefined) {
    const cached = searchCache.get(cacheKey);
    if (cached) {
      searchCache.delete(cacheKey);
      searchCache.set(cacheKey, cached);
      return cached;
    }
  }
  let items = mergeVariants(collect(k, enabled, 200));
  let used = k;
  if (!items.length && ap && elided !== k) {
    items = mergeVariants(collect(elided, enabled, 200));
    used = elided;
  }
  const viaForm = (i: Hit, u: string) => i.form !== undefined && i.mk === u;
  const complete = await addRedirects(items, used, enabled, stale);
  if (stale()) return emptySearch();
  function finish(result: SearchResult): SearchResult {
    // A failed MDX read can succeed on the next search.
    if (complete && cacheKey !== undefined && result.items.every(hit =>
      hit.h.length <= 512 && hit.k.length <= 512 && (hit.form?.length ?? 0) <= 512 && (hit.mk?.length ?? 0) <= 512)) {
      searchCache.set(cacheKey, result);
      if (searchCache.size > SEARCH_CACHE_LIMIT) searchCache.delete(searchCache.keys().next().value!);
    }
    return result;
  }
  withAllDicts(items, enabled);
  const exact = items.some((i) => i.k === used || viaForm(i, used));
  const prefOf = (i: Hit, u: string) =>
    i.k === u ? -10 : viaForm(i, u) ? -9 - 0.05 * Math.min(i.dicts.length, 8) : score(0.2 + 0.1 * Math.min(i.k.length - u.length, 6), i.dicts.length);
  const pref = (i: Hit) => prefOf(i, used);
  if (exact || k.length < 4) {
    items.sort((a, b) => pref(a) - pref(b));
    return finish({ items: items.slice(0, 8), fuzzy: false });
  }

  // опечатки: все ключи на ту же первую букву (в отсортированном порядке они идут подряд)
  const max = k.length > 7 ? 2 : 1;
  const near: { kk: string; d: number; cp: number }[] = [];
  let prev = '';
  let deadline=performance.now()+12;
  for (let p = lowerBound(k[0]); p < order.length; p++) {
    if((p&1023)===0&&performance.now()>deadline){await new Promise<void>(r=>setTimeout(r,0));if(stale())return emptySearch();deadline=performance.now()+12;}
    const o = order[p],
      kk = K[o];
    if (kk[0] !== k[0]) break;
    if (kk === prev || !enabled[D[o]] || hiddenOrdinal(o)) continue;
    // Every enabled occurrence of the same normalized key has the same distance.
    prev = kk;
    const d = lev(k, kk, max);
    if (d <= max) {
      let cp = 0;
      while (cp < k.length && k[cp] === kk[cp]) cp++;
      near.push({ kk, d, cp });
    }
  }
  near.sort((a, b) => a.d - b.d || b.cp - a.cp);
  const have = new Set(items.map((i) => i.k));
  const fuzzyHits: { hit: Hit; sc: number }[] = [];
  const raw: Hit[] = [];
  const closest = near.slice(0, 80);
  for (const n of closest) if (!have.has(n.kk)) raw.push(...hitsForKey(n.kk, enabled));
  const nearOf = new Map(closest.map((n) => [n.kk, n]));
  for (const hit of mergeVariants(raw)) {
    const n = nearOf.get(hit.mk ?? hit.k)!;
    // общее начало с запросом — признак того, что слово то самое (опечатка чаще в конце)
    fuzzyHits.push({ hit, sc: score(n.d, hit.dicts.length) - 0.08 * n.cp + 0.02 * Math.abs(hit.k.length - k.length) });
  }

  if (!items.length && !fuzzyHits.length && !ap && elided !== k) {
    const e = mergeVariants(collect(elided, enabled, 200));
    if (e.length) return finish({ items: e.sort((a, b) => prefOf(a, elided) - prefOf(b, elided)).slice(0, 8), fuzzy: false });
  }
  const ranked = [
    ...items.map((hit) => ({ hit, sc: pref(hit) })),
    ...fuzzyHits,
  ].sort((a, b) => a.sc - b.sc).slice(0, 8);
  const seen = new Set<string>();
  const out = ranked.filter((r) => !seen.has(r.hit.h.toLowerCase()) && !!seen.add(r.hit.h.toLowerCase())).map((r) => r.hit);
  return finish({ items: withAllDicts(out, enabled), fuzzy: out.some((i) => !i.k.startsWith(used) && !viaForm(i, used)) });
}

/* ---------- статья ---------- */
async function readEntry(di: number, ei: number, depth = 0): Promise<string> {
  const generation = loadSeq;
  const html = await dicts[di].reader!.read(ei);
  if (generation !== loadSeq) throw new Error('Список словарей изменился.');
  const m = /^@@@LINK=(.+)/.exec(html.trim());
  if (m && depth < 5) {
    const name = m[1].trim(),
      target = key(name);
    let any = -1;
    for (let p = lowerBound(target); p < order.length && K[order[p]] === target; p++) {
      const o = order[p];
      if (D[o] !== di) continue;
      if (headword(o) === name) return readEntry(di, E[o], depth + 1);
      if (any < 0) any = E[o];
    }
    if (any >= 0) return readEntry(di, any, depth + 1);
  }
  return html;
}

async function article(h: string, enabled: boolean[], exact = false,limit=8): Promise<ArticlePart[]> {
  const want = exact ? spelling(h) : h.toLowerCase();
  const keys = new Set(exact ? [key(h), key(want)] : [key(h)]);
  const perDict = new Map<number, number[]>();
  for (const k of keys) {
    for (let p = lowerBound(k); p < order.length && K[order[p]] === k; p++) {
      const o = order[p];
      if (!enabled[D[o]] || (exact && spelling(headword(o)) !== want)) continue;
      const l = perDict.get(D[o]) ?? [];
      l.push(o);
      perDict.set(D[o], l);
    }
  }
  return Promise.all(
    [...perDict.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(async ([di, os]): Promise<ArticlePart> => {
        try {
          return await readPart(di, os, h.toLowerCase(),limit);
        } catch (e) { // один неисправный словарь (файл удалён или изменился) не должен ронять остальные карточки
          const msg = (e instanceof Error ? e.message : String(e)).replace(/[<>&]/g, '');
          return { dict: di, entries: [{ h, html: '<p><i>Не удалось прочитать статью из этого словаря: ' + msg + '. Возможно, файл изменился или был перемещён: подключите папку заново.</i></p>' }] };
        }
      }),
  );
}

async function readPart(di: number, os: number[], want: string,limit:number): Promise<ArticlePart> {
  const generation = loadSeq;
  const exact = os.filter((o) => headword(o).toLowerCase() === want);
  const candidates=[...new Map((exact.length?exact:os).map(o=>[E[o],o])).values()];
  const use=candidates.slice(0,Math.max(8,Number.isSafeInteger(limit)?limit:8));
  const all:ArticlePart['entries']=[];
  for (let i = 0; i < use.length; i += 8) {
    if (generation !== loadSeq) throw new Error('Список словарей изменился.');
    all.push(...await Promise.all(use.slice(i, i + 8).map(async o => {
      const entryId = E[o];
      const html = await readEntry(di, entryId);
      if (generation !== loadSeq) throw new Error('Список словарей изменился.');
      return { h: displayHeading(di, entryId, html), html, entryId };
    })));
  }
  // несколько заголовков/синонимов могут вести на одну и ту же статью
  const seen = new Set<string>();
  const entries = all.filter((e) => !seen.has(e.html) && !!seen.add(e.html));
  return { dict: di, entries,...(use.length<candidates.length?{more:{loaded:use.length,total:candidates.length}}:{}) };
}

/* ---------- упоминания в тематических тезаурусах ---------- */
async function thematicSearch({ generation, q, sourceIds }: Extract<Req, { t: 'thematic-search' }>) {
  const current = () => generation === thematicGeneration;
  if (!current() || !q.trim() || q.trim().length > 200) return [];
  const enabled = new Set(sourceIds);
  const hits = [];
  for (const { src, reader } of dicts) {
    if (!enabled.has(src.id) || !isThematicSource(src) || !reader) continue;
    if(thematicStyle(src.id)==='dornseiff'&&src.format==='dsl'){
      if(!dornseiffCatalogs.has(src.id))dornseiffCatalogs.set(src.id,dornseiffCatalog(reader));
      const catalog=dornseiffCatalogs.get(src.id);
      if(catalog){
        hits.push(...await searchDornseiff(catalog,q,generation,src.id,current));
        if(!current())return [];
        continue;
      }
    }
    let pending = thematicIndexes.get(src.id);
    if (!pending) {
      pending = buildThematicIndex(reader, current);
      thematicIndexes.set(src.id, pending);
    }
    const index = await pending;
    if (!current()) return [];
    if (index) hits.push(...findThematicMentions(index, q, generation, src.id));
  }
  return hits.filter(h=>h.kind==='dornseiff').concat(hits.filter(h=>!h.kind).slice(0,8));
}

async function thematicArticle({ generation, sourceId, entry }: ThematicEntry) {
  if (generation !== thematicGeneration) return null;
  const catalog=dornseiffCatalogs.get(sourceId);
  if(catalog){const result=await openDornseiff(catalog,entry);return generation===thematicGeneration?result:null;}
  const index = await thematicIndexes.get(sourceId);
  const article = generation === thematicGeneration ? index?.articles.get(entry) : undefined;
  return article ? { heading: article.heading, text: article.text.trim() } : null;
}

/* ---------- ресурсы статей ---------- */
const looseIdx = new Map<number, NameIndex<File>>();
function looseResources(di:number){
  let idx = looseIdx.get(di);
  if (!idx) {
    idx = new NameIndex<File>();
    for (const [path, f] of Object.entries(dicts[di].src.res)) idx.add(path, f);
    looseIdx.set(di, idx);
  }
  return idx;
}
/** Ресурс словаря: сначала внутри его контейнера (MDD, ZIP, Slob), затем файлы рядом с ним. */
async function resource(di: number, name: string): Promise<Resource | null> {
  const generation = loadSeq;
  const d = dicts[di];
  if (thematicGeneration === undefined || !d?.reader) return null;
  const inside = await d.reader.resource?.(name);
  if (generation !== loadSeq) return null;
  if (inside) return inside;
  const f = looseResources(di).get(name);
  return f ? { mime: mimeOf(f.name), data: new Uint8Array(await f.arrayBuffer()) } : null;
}
/* ---------- поиск по тексту статей ---------- */
const cancelled = new Set<number>();
const activeScans = new Set<number>();
const articleOrders = new Map<number, Uint32Array>();

/** По одной записи на статью, в порядке расположения в файле (так читать быстрее всего). */
function articleOrder(di: number): Uint32Array {
  let a = articleOrders.get(di);
  if (a) return a;
  const r = dicts[di].reader!;
  const n = r.headwords.length;
  a = orderedArticles(n, r.bodyId ? i => r.bodyId!(i) : undefined);
  articleOrders.set(di, a);
  return a;
}

const squeeze = (s: string) => s.replace(/\s+/g, ' ');
/** До двух фрагментов вокруг первой части запроса; в каждом подсвечены все части. */
function snippets(text: string, res: RegExp[]): FtSnippet[] {
  const any = new RegExp(res.map((r) => `(?:${r.source})`).join('|'), 'giu');
  const g = new RegExp(res[0].source, 'giu');
  const out: FtSnippet[] = [];
  for (let m = g.exec(text); m && out.length < 2; m = g.exec(text)) {
    const a = Math.max(0, m.index - 70), b = Math.min(text.length, m.index + m[0].length + 90);
    const win = text.slice(a, b);
    const segs: [string, 0 | 1][] = [];
    let at = 0;
    any.lastIndex = 0;
    for (let x = any.exec(win); x; x = any.exec(win)) {
      if (!x[0]) { any.lastIndex++; continue; }
      if (x.index > at) segs.push([squeeze(win.slice(at, x.index)), 0]);
      segs.push([squeeze(x[0]), 1]);
      at = x.index + x[0].length;
    }
    if (at < win.length) segs.push([squeeze(win.slice(at)), 0]);
    out.push({ segs, l: a > 0, r: b < text.length });
    g.lastIndex = m.index + m[0].length + 40;
  }
  return out.length ? out : [{ segs: [[squeeze(text.slice(0, 160)), 0]], l: false, r: text.length > 160 }];
}

const HIT_CAP = 300;
async function ftsearch(id: number, q: string, all: boolean, enabled: boolean[], order_: number[]) {
  // части запроса; сначала самые длинные: они реже встречаются, и проверка отсекает статью раньше
  const generation = loadSeq;
  const res = parseTerms(q, all).map((t) => buildSearchRegex(t)).filter((r): r is RegExp => !!r).sort((x, y) => y.source.length - x.source.length);
  const re = res.length ? res : null;
  const list = thematicGeneration === undefined ? [] : order_.filter((di) => enabled[di] && dicts[di]?.reader);
  let scanned = 0, found = 0;
  const send = (m: Omit<Extract<Res, { t: 'ft' }>, 't' | 'id' | 'dictCount'>) => post({
    t: 'ft', id, dictCount: list.length, ...m,
    ...(generation !== loadSeq ? { hits: [], finished: true, stopped: true } : {}),
  });
  if (!re) { send({ hits: [], dict: -1, dictNo: 0, done: 0, total: 0, scanned: 0, finished: true }); return; }
  activeScans.add(id);
  let batch: FtHit[] = [];
  let last = performance.now();
  try {
    for (let d = 0; d < list.length; d++) {
      const di = list[d];
      if (generation !== loadSeq || cancelled.has(id)) { send({ hits: batch, dict: di, dictNo: d, done: 0, total: 0, scanned, finished: true, stopped: true }); return; }
      const r = dicts[di].reader!;
      const ids = articleOrder(di);
      r.scan?.(true); // читать файл крупными кусками
      try {
        for (let k = 0; k < ids.length; k++) {
          if (generation !== loadSeq || cancelled.delete(id)) { send({ hits: batch, dict: di, dictNo: d, done: k, total: ids.length, scanned, finished: true, stopped: true }); return; }
          const i = ids[k];
          let text: string | undefined, raw: string | undefined;
          try { if(r.text)text=await r.text(i);else {raw=await r.read(i);text=plainFast(raw);} } catch { /* still yield and check cancellation */ }
          if (generation !== loadSeq || cancelled.has(id)) { send({ hits: batch, dict: di, dictNo: d, done: k, total: ids.length, scanned, finished: true, stopped: true }); return; }
          if (text !== undefined) scanned++;
          if (text !== undefined && re.every((x) => x.test(text!))) {
            batch.push({ dict: di, i, h: raw!==undefined?displayHeading(di,i,raw):r.headwords[i], sn: snippets(text, re) });
            if (++found >= HIT_CAP) { send({ hits: batch, dict: di, dictNo: d, done: k, total: ids.length, scanned, finished: true, capped: true }); return; }
          }
          const now = performance.now();
          if (now - last > 180) { // отдать накопленное и дать воркеру принять «остановить»
            last = now;
            send({ hits: batch, dict: di, dictNo: d, done: k + 1, total: ids.length, scanned });
            batch = [];
            await new Promise((ok) => setTimeout(ok));
            if (generation !== loadSeq || cancelled.has(id)) { send({ hits: batch, dict: di, dictNo: d, done: k + 1, total: ids.length, scanned, finished: true, stopped: true }); return; }
          }
        }
      } finally { r.scan?.(false); }
    }
    send({ hits: batch, dict: -1, dictNo: list.length, done: 0, total: 0, scanned, finished: true });
  } catch (e) {
    send({ hits: batch, dict: -1, dictNo: 0, done: 0, total: 0, scanned, finished: true, stopped: true });
  } finally { activeScans.delete(id); cancelled.delete(id); }
}

function stats() {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return { heapMB: mem ? Math.round(mem.usedJSHeapSize / 1e6) : -1, entries: K.length, dicts: dicts.filter((d) => d.reader).length };
}

const browseIndexes=new Map<string,SourceBrowse>();
function browseSource(generation:number,sourceId:string){
 if(generation!==thematicGeneration)throw new Error('Список источников изменился. Откройте библиотеку снова.');
 const di=dicts.findIndex(d=>d.src.id===sourceId), reader=dicts[di]?.reader;
 if(!reader)throw new Error('Источник ещё не готов или недоступен.');
 return {di,reader};
}
const diagnosticJobs=new Map<number,AbortController>();
self.onmessage = async (ev: MessageEvent<Req>) => {
  const m = ev.data;
  try {
    if (m.t === 'load') await load(m.id, m.sources);
    else if(m.t==='diagnostic-cancel')diagnosticJobs.get(m.id)?.abort();
    else if(m.t==='diagnose'){
      const di=dicts.findIndex(d=>d.src.id===m.sourceId);
      if(di<0||thematicGeneration===undefined||m.generation!==thematicGeneration)throw Error('Dictionary changed');
      const job=new AbortController();diagnosticJobs.set(m.id,job);
      try{
        const {src,reader}=dicts[di];
        const report=await inspectDictionary(src,reader,!!FORMATS[src.format],di,m.generation,m.sampleLimit,
          {order,keys:K,dict:D,entry:E,lowerBound,hasLooseResource:name=>!!looseResources(di).get(name)},()=>!job.signal.aborted&&m.generation===thematicGeneration,
          (phase,done,total)=>post({t:'diagnostic-progress',id:m.id,phase,done,total}));
        if(m.generation!==thematicGeneration)throw Error('Dictionary changed');
        post({t:'diagnosed',id:m.id,report});
      }finally{diagnosticJobs.delete(m.id);}
    }
    else if(m.t==='lex-index'){
      const {di,reader}=browseSource(m.generation,m.sourceId),name=dicts[di].src.main.name;
      if(m.key.startsWith('legend:')){
        const src=dicts[di].src,main=src.aux['abbr'];if(!main)throw Error('Нет справочника сокращений.');
        let pending=legendIndexes.get(m.sourceId);
        if(!pending){
          pending=(async()=>{const {reader:r}=await dsl.open({...src,main,mdd:[],aux:{},res:{}},undefined,()=>{});const rows=[];let failed=0;for(let i=0;i<r.headwords.length;i++){if(m.generation!==thematicGeneration)throw Error('Источник изменился.');try{rows.push({label:r.headwords[i],text:plainFast(await r.read(i)).trim()});}catch{failed++;}}return {title:'Сокращения',hits:[],rows,scanned:r.headwords.length-failed,failed};})();
          legendIndexes.set(m.sourceId,pending);const task=pending;void task.catch(()=>{if(legendIndexes.get(m.sourceId)===task)legendIndexes.delete(m.sourceId);});
        }
        const result=await pending;if(m.generation!==thematicGeneration)throw Error('Источник изменился.');post({t:'lex-index',id:m.id,result});return;
      }
      if(isOxford(name)){
        let pending=oxfordIndexes.get(m.sourceId);if(!pending){pending=buildOxford(reader,()=>m.generation===thematicGeneration);oxfordIndexes.set(m.sourceId,pending);const task=pending;void task.catch(()=>{if(oxfordIndexes.get(m.sourceId)===task)oxfordIndexes.delete(m.sourceId);});}
        const index=await pending;if(m.generation!==thematicGeneration)throw Error('Источник изменился.');post({t:'lex-index',id:m.id,result:index.lookup(m.key)});return;
      }
      if(isRey(name)){
        let pending=reyIndexes.get(m.sourceId);if(!pending){pending=buildRey(reader,()=>m.generation===thematicGeneration);reyIndexes.set(m.sourceId,pending);const task=pending;void task.catch(()=>{if(reyIndexes.get(m.sourceId)===task)reyIndexes.delete(m.sourceId);});}
        const index=await pending,result=await index.lookup(m.key);if(m.generation!==thematicGeneration)throw Error('Источник изменился.');post({t:'lex-index',id:m.id,result});return;
      }
      const kind=isBbi(name)?'bbi':isActivator(name)?'activator':null;if(!kind)throw Error('Источник не поддерживается.');
      let pending=lexIndexes.get(m.sourceId);
      if(!pending){pending=buildLexIndex(reader,kind,()=>m.generation===thematicGeneration);lexIndexes.set(m.sourceId,pending);const task=pending;void task.catch(()=>{if(lexIndexes.get(m.sourceId)===task)lexIndexes.delete(m.sourceId);});}
      const index=await pending;if(m.generation!==thematicGeneration)throw Error('Источник изменился.');
      post({t:'lex-index',id:m.id,result:index.lookup(m.key)});
    }
    else if(m.t==='robert-tableaux'){
      const {di,reader}=browseSource(m.generation,m.sourceId);
      if(!isGrandRobert(dicts[di].src.main.name))throw Error('Не Grand Robert.');
      let pending=robertIndexes.get(m.sourceId);
      if(!pending){pending=buildTableaux(reader,()=>m.generation===thematicGeneration);robertIndexes.set(m.sourceId,pending);const task=pending;void task.catch(()=>{if(robertIndexes.get(m.sourceId)===task)robertIndexes.delete(m.sourceId);});}
      const index=await pending;if(m.generation!==thematicGeneration)throw Error('Источник изменился.');
      post({t:'robert-tableaux',id:m.id,index});
    }
    else if(m.t==='browse'){
      const {reader}=browseSource(m.generation,m.sourceId);
      let index=browseIndexes.get(m.sourceId);
      if(!index){index=new SourceBrowse(reader.headwords,reader.hiddenEntries);if(browseIndexes.size>=3)browseIndexes.delete(browseIndexes.keys().next().value!);}
      else browseIndexes.delete(m.sourceId);
      browseIndexes.set(m.sourceId,index);
      post({t:'browse',id:m.id,...index.page(m.offset,m.prefix,m.locale)});
    }
    else if(m.t==='source-entry'){
      const {di,reader}=browseSource(m.generation,m.sourceId);
      if(!Number.isInteger(m.entry)||m.entry<0||m.entry>=reader.headwords.length)throw new Error('Нет такой статьи.');
      const html=await readEntry(di,m.entry);
      if(m.generation!==thematicGeneration)throw new Error('Источник изменился.');
      post({t:'source-entry',id:m.id,parts:[{dict:di,entries:[{h:displayHeading(di,m.entry,html),html,entryId:m.entry}]}]});
    }
    else if(m.t==='coverage')post({t:'coverage',id:m.id,...coverageLookup(m)});
    else if (m.t === 'search') {
      const epoch = ++searchEpoch, generation = loadSeq;
      const stale = () => epoch !== searchEpoch || generation !== loadSeq;
      const result = await search(m.q, m.enabled, stale);
      post({ t: 'search', id: m.id, ...(stale() ? emptySearch() : result) });
    }
    else if (m.t === 'article') {
      const generation = loadSeq;
      const parts = await article(m.h, m.enabled, m.exact, m.limit);
      post({ t: 'article', id: m.id, parts: generation === loadSeq ? parts : [] });
    }
    else if (m.t === 'thematic-search') post({ t: 'thematic-search', id: m.id, hits: await thematicSearch(m) });
    else if (m.t === 'thematic-article') post({ t: 'thematic-article', id: m.id, article: await thematicArticle(m) });
    else if (m.t === 'stats') post({ t: 'stats', id: m.id, ...stats() });
    else if (m.t === 'ftsearch') await ftsearch(m.id, m.q, m.all, m.enabled, m.order);
    else if (m.t === 'ftcancel') { if (activeScans.has(m.id)) cancelled.add(m.id); }
    else if (m.t === 'clear') { await cacheClear(); post({ t: 'cleared', id: m.id }); }
    else if (m.t === 'resource') {
      const generation = loadSeq;
      const resourceResult = await resource(m.dict, m.name);
      const r = generation === loadSeq ? resourceResult : null;
      const data = r ? (r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer) : null;
      (self as unknown as { postMessage(m: Res, t: Transferable[]): void }).postMessage({ t: 'resource', id: m.id, mime: r?.mime ?? '', data }, data ? [data] : []);
    }
  } catch (e) {
    post({ t: 'fail', id: m.id, message: e instanceof Error ? e.message : String(e) });
  }
};
