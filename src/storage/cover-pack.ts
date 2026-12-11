import type { Entry } from './folder';
import { nameKey } from './display-names';

export const COVER_PACK_FILE = 'Slovar covers.json';
const maxBytes = 512 * 1024;

/** Local-only metadata: accept only bounded 64x80 PNG images, not URLs or SVG. */
function pngUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return;
  try {
    const binary = atob(value);
    if (btoa(binary)!==value) return;
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const signature = [137,80,78,71,13,10,26,10];
    if (bytes.length < 45 || !signature.every((b,i)=>bytes[i]===b)) return;
    const data = new DataView(bytes.buffer);
    if (data.getUint32(8)!==13 || data.getUint32(12)!==0x49484452 ||
        data.getUint32(16)!==64 || data.getUint32(20)!==80 ||
        data.getUint32(bytes.length-8)!==0x49454e44) return;
    return 'data:image/png;base64,' + value;
  } catch { return; }
}

export async function readCoverPack(entries: Entry[], ids: string[]): Promise<Map<string,string>> {
  const result = new Map<string,string>();
  const packs = entries.filter(e=>e.path===COVER_PACK_FILE);
  if (packs.length!==1 || packs[0].file.size>maxBytes) return result;
  try {
    const raw: unknown = JSON.parse((await packs[0].file.text()).replace(/^\uFEFF/, ''));
    if (!raw || typeof raw!=='object' || !('version' in raw) || raw.version!==1 ||
        !('covers' in raw) || !raw.covers || typeof raw.covers!=='object' || Array.isArray(raw.covers)) return result;
    const pairs = Object.entries(raw.covers);
    if (pairs.length>5000) return result;
    const actual = new Map<string,string>();
    const ambiguous = new Set<string>();
    for (const id of ids) {
      const key=nameKey(id);
      if (actual.has(key)) ambiguous.add(key);
      else actual.set(key,id);
    }
    const seenImages = new Map<string,string>();
    const repeated = new Set<string>();
    const seenIds = new Set<string>();
    for (const [path, data] of pairs) {
      const key=nameKey(path), id=actual.get(key);
      if (!id || ambiguous.has(key)) continue;
      if (seenIds.has(id)) { result.delete(id); continue; }
      seenIds.add(id);
      const url=pngUrl(data);
      if (!url || repeated.has(url)) continue;
      const previous=seenImages.get(url);
      if (previous) { result.delete(previous); repeated.add(url); continue; }
      seenImages.set(url,id);
      result.set(id,url);
    }
    return result;
  } catch { return new Map(); }
}
