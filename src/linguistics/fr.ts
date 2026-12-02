export type Entry = [string[], string[][]];
let folder = new URL('./fr/', globalThis.location.href);
export function setFolder(base:string){folder = new URL('./fr/',base);}
const cacheName = 'slovar-fr-morphalou31-v1';
const marker = new URL('manifest.json', folder).href;
const cache = () => caches.open(cacheName);
export async function installed() { return !!await (await cache()).match(marker); }
let loading: Promise<void> | undefined;
export function install(progress: (n: number, total: number) => void) {
  loading ??= download(progress).finally(() => { loading = undefined; });
  return loading;
}
async function download(progress: (n: number, total: number) => void) {
  const request = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw Error('Ошибка загрузки ' + response.status);
    return response;
  };
  const manifest = await request(marker);
  const files: [string,string][] = Object.entries(await manifest.clone().json());
  const storage = await cache();
  let next = 0, done = 0;
  async function part() {
    while (next < files.length) {
      const [name, hash] = files[next++];
      const url = new URL(name, folder).href;
      if (!await storage.match(url)) {
        const bytes = await (await request(url)).arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        if (Array.from(digest, b => b.toString(16).padStart(2,'0')).join('') !== hash) throw Error('Неверная контрольная сумма');
        await storage.put(url, new Response(bytes));
      }
      progress(++done, files.length);
    }
  }
  const results = await Promise.allSettled(Array.from({length: 4}, part));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  await storage.put(marker, manifest);
}
async function shard<T>(name: string): Promise<T> {
  const response = await (await cache()).match(new URL(name + '.gz', folder));
  if (!response?.body) { await (await cache()).delete(marker); throw Error('Подключите пакет повторно'); }
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
const exact = (s: string) => s.normalize('NFC').toLowerCase().replace(/’/g,"'");
const fold = (s: string) => exact(s).normalize('NFD').replace(/\p{M}/gu,'');
export interface Analysis { entry: Entry; matches: string[][]; approximate: boolean; prefix: string }
async function lookup(word: string, prefix = ''): Promise<Analysis[]> {
  const term = fold(word);
  let hash = 0;
  for (const ch of term) hash = (31 * hash + ch.codePointAt(0)!) % 64;
  const ids = (await shard<Record<string,number[]>>('forms-' + hash))[term] || [];
  const results: Analysis[] = [];
  for (const bucket of new Set(ids.map(id => id % 64))) {
    const entries = await shard<Record<string,Entry>>('entries-' + bucket);
    for (const id of ids.filter(i => i % 64 === bucket)) {
      const entry = entries[id];
      const forms = entry[1].filter(f => fold(f[0]) === term);
      const precise = forms.filter(f => exact(f[0]) === exact(word));
      results.push({entry, matches: precise.length ? precise : forms, approximate: !precise.length && exact(entry[0][0]) !== exact(word), prefix});
    }
  }
  return results.sort((a,b) => Number(a.approximate)-Number(b.approximate));
}
export async function analyse(text: string) {
  const word = text.trim();
  const whole = await lookup(word);
  if (whole.some(x => !x.approximate)) return whole;
  const stripped = exact(word).replace(/^se\s+|^(?:[cdjlmnst]|qu)'/,'').replace(/-(?:t-)?(?:je|tu|il|elle|on|nous|vous|ils|elles)$/,'');
  if (stripped === exact(word)) return whole;
  return [...whole,...await lookup(stripped, word)];
}
let tagData: Promise<Record<string,string[]>> | undefined;
export async function verbTags(lemma:string) {
  tagData ??= cache().then(async c=>{
    const response=await c.match(new URL('frames.json',folder));
    if(!response) throw Error('Нет данных Grammalecte');
    return response.json();
  }).catch(e=>{tagData=undefined;throw e});
  return (await tagData)![lemma] || [];
}
