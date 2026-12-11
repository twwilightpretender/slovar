import type { Entry } from './folder';

export const DISPLAY_NAMES_FILE = 'Slovar names.json';
export const METADATA_MAX_BYTES = 512 * 1024;
export const nameKey = (path: string) => path.normalize('NFC');

/** Optional local display labels. They never alter source identity or dictionary contents. */
export async function readDisplayNames(entries: Entry[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const manifests = entries.filter(e => e.path === DISPLAY_NAMES_FILE);
  if (manifests.length !== 1 || manifests[0].file.size > METADATA_MAX_BYTES) return result;
  try {
    const data: unknown = JSON.parse((await manifests[0].file.text()).replace(/^\uFEFF/, ''));
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 ||
        !('names' in data) || !data.names || typeof data.names !== 'object' || Array.isArray(data.names)) return result;
    const pairs = Object.entries(data.names);
    if (pairs.length > 5000) return result;
    const actual = new Set(entries.map(e => nameKey(e.path)));
    const ambiguous = new Set<string>();
    for (const [path, name] of pairs) {
      if (!path || path.length > 2048 || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) continue;
      const key = nameKey(path);
      if (!actual.has(key) || typeof name !== 'string' || /[\u0000-\u001f\u007f]/u.test(name)) continue;
      const label = name.trim().replace(/\s+/gu, ' ');
      if (!label || label.length > 80 || ambiguous.has(key)) continue;
      if (result.has(key) && result.get(key) !== label) {
        result.delete(key); ambiguous.add(key); continue;
      }
      result.set(key, label);
    }
    return result;
  } catch { return new Map(); }
}
