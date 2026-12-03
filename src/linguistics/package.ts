export type Manifest = Record<string, string>;
const legacyCache = 'slovar-fr-morphalou31-v1';
const releaseCache = 'slovar-fr-pack-v2';
const required = [
  ...Array.from({ length: 64 }, (_, n) => ['forms-'+n+'.gz', 'entries-'+n+'.gz']).flat(),
  'frames.json',
];
const optional = ['lefff.json', 'lefff-frames.gz', 'elision.json', 'collocations.gz', 'synonyms.gz', 'wiktionary-aux.json', 'corpus-aux.json','wiki-conjugation-aux.json'];

let folder = new URL('./fr/', globalThis.location.href);
export function setFolder(base: string) { folder = new URL('./fr/', base); }
function url(name: string) { return new URL(name, folder).href; }
function marker() { return url('.active-release'); }
function checkedManifest(value: unknown): Manifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Некорректный манифест');
  const files = value as Manifest;
  if (!required.every(name => Object.hasOwn(files, name)) ||
      Object.entries(files).some(([name, hash]) =>
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]*\.(?:json|gz)$/.test(name) || typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash))) {
    throw Error('Некорректный манифест');
  }
  // Forward compatibility: an older shell may read a newer data manifest.
  // Validate all names/hashes, but never download or interpret unknown parts.
  // Required core shards are still mandatory; known bytes still pass SHA-256.
  return Object.fromEntries(Object.entries(files).filter(([name])=>required.includes(name)||optional.includes(name)));
}
interface Release { storage: Cache; files: Manifest; legacy: boolean }
export async function activeRelease(): Promise<Release | undefined> {
  const storage = await caches.open(releaseCache);
  const current = await storage.match(marker());
  if (current) return { storage, files: checkedManifest(await current.json()), legacy: false };
  const old = await caches.open(legacyCache);
  const manifest = await old.match(url('manifest.json'));
  if (manifest) return { storage: old, files: checkedManifest(await manifest.json()), legacy: true };
}
export async function packageStatus() {
  const release = await activeRelease();
  return {
    installed:!!release,
    current:!!release && optional.every(name => Object.hasOwn(release.files, name)),
  };
}

function key(name: string, hash: string) { return url('.data/'+hash+'/'+name); }
async function valid(response: Response | undefined, hash: string) {
  if (!response) return false;
  const bytes = await response.arrayBuffer();
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(actual, b => b.toString(16).padStart(2, '0')).join('') === hash;
}
async function request(name: string) {
  const response = await fetch(url(name), { cache: 'no-store' });
  if (!response.ok) throw Error('Ошибка загрузки '+response.status);
  return response;
}
let installing: Promise<void> | undefined;
export function install(progress: (n: number, total: number) => void) {
  installing ??= download(progress).finally(() => { installing = undefined; });
  return installing;
}
async function download(progress: (n: number, total: number) => void) {
  const manifest = checkedManifest(await (await request('manifest.json')).json());
  const files = Object.entries(manifest);
  const storage = await caches.open(releaseCache);
  const old = await caches.open(legacyCache);
  let next = 0, done = 0;
  async function part() {
    while (next < files.length) {
      const [name, hash] = files[next++];
      const address = key(name, hash);
      const cached = await storage.match(address);
      if (!await valid(cached, hash)) {
        const previous = await old.match(url(name));
        const response = previous && await valid(previous.clone(), hash) ? previous : await request(name);
        if (!await valid(response.clone(), hash)) throw Error('Неверная контрольная сумма: '+name);
        await storage.put(address, response);
      }
      progress(++done, files.length);
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 4 }, part));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  // A single atomic write exposes the complete release. The previous manifest
  // and its content-addressed parts remain usable for in-flight lookups.
  await storage.put(marker(), Response.json(manifest));
}
export async function readPart(release: Release, name: string) {
  const hash = release.files[name];
  if (!hash) return undefined;
  const response = await release.storage.match(release.legacy ? url(name) : key(name, hash));
  if (!response?.body) throw Error('Часть пакета недоступна. Обновите пакет.');
  if (optional.includes(name) && !await valid(response.clone(), hash)) {
    throw Error('Неверная контрольная сумма: '+name+'. Обновите пакет.');
  }
  return response;
}
