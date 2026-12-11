import type { Entry } from './folder';
import { METADATA_MAX_BYTES, nameKey } from './display-names';

export const COVER_PACK_FILE = 'Slovar covers.json';
const width = 64, height = 80;
const depths = new Map([[0,[1,2,4,8,16]],[2,[8,16]],[3,[1,2,4,8]],[4,[8,16]],[6,[8,16]]]);
const channels = new Map([[0,1],[2,3],[3,1],[4,2],[6,4]]);
const adam7 = [[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]];

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

async function validScanlines(chunks: BlobPart[], depth: number, color: number, interlace: number) {
  const rows = (interlace ? adam7 : [[0,0,1,1]]).flatMap(([x,y,dx,dy]) => {
    const rowBytes = Math.ceil(Math.ceil((width-x)/dx) * depth * channels.get(color)! / 8);
    return Array<number>(Math.ceil((height-y)/dy)).fill(rowBytes);
  });
  const reader = new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let row = 0, remaining = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return row === rows.length && remaining === 0;
      for (let at = 0; at < value.length;) {
        if (!remaining) {
          if (row === rows.length || value[at++] > 4) return false;
          remaining = rows[row++];
        }
        const skip = Math.min(remaining, value.length - at);
        at += skip;
        remaining -= skip;
      }
    }
  } finally {
    try { await reader.cancel(); } catch { /* decoder already failed */ }
    reader.releaseLock();
  }
}

/** Validate the static raster and keep only chunks used to display it. */
async function pngUrl(value: unknown): Promise<string | undefined> {
  if (typeof value !== 'string' || value.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return;
  try {
    const binary = atob(value);
    if (btoa(binary)!==value) return;
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const signature = [137,80,78,71,13,10,26,10];
    if (bytes.length < 45 || !signature.every((b,i)=>bytes[i]===b)) return;
    const data = new DataView(bytes.buffer);
    const depth = bytes[24], color = bytes[25], interlace = bytes[28];
    if (data.getUint32(8)!==13 || data.getUint32(12)!==0x49484452 ||
        data.getUint32(16)!==width || data.getUint32(20)!==height ||
        !depths.get(color)?.includes(depth) || bytes[26] || bytes[27] || interlace > 1) return;
    const packed: BlobPart[] = [], kept = [binary.slice(0,8)];
    let palette = 0, idatEnded = false, transparency = false;
    for (let at = 8; at + 12 <= bytes.length;) {
      const length = data.getUint32(at), end = at + length + 12;
      if (end > bytes.length || crc32(bytes.subarray(at+4,end-4)) !== data.getUint32(end-4)) return;
      const type = binary.slice(at+4,at+8);
      if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type)) return;
      if (packed.length && type !== 'IDAT') idatEnded = true;
      if (type === 'IHDR') {
        if (at !== 8) return;
      } else if (type === 'PLTE') {
        if (palette || transparency || packed.length || color === 0 || color === 4 ||
            !length || length % 3 || length > (color === 3 ? 3 * 2**depth : 768)) return;
        palette = length / 3;
      } else if (type === 'tRNS') {
        if (transparency || packed.length ||
            !(color === 0 && length === 2 || color === 2 && length === 6 ||
              color === 3 && length > 0 && length <= palette)) return;
        transparency = true;
      } else if (type === 'IDAT') {
        if (idatEnded || color === 3 && !palette) return;
        packed.push(bytes.subarray(at+8,end-4));
      } else if (type === 'IEND') {
        if (length || end !== bytes.length || !packed.length || !await validScanlines(packed,depth,color,interlace)) return;
        kept.push(binary.slice(at,end));
        const png = kept.join('');
        const url = 'data:image/png;base64,' + btoa(png);
        if (typeof createImageBitmap === 'function') {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(png,c=>c.charCodeAt(0))],{type:'image/png'}));
          try { if (bitmap.width !== width || bitmap.height !== height) return; } finally { bitmap.close(); }
        } else if (typeof Image === 'function') {
          const image = new Image();
          image.src = url;
          await image.decode();
        }
        return url;
      } else {
        if (/^[A-Z]/.test(type)) return; // Unknown critical chunk.
        // The static cover needs no text, compressed profile or animation chunks.
        at = end;
        continue;
      }
      kept.push(binary.slice(at,end));
      at = end;
    }
  } catch { return; }
}

function parseUniqueJson(text: string): unknown {
  const objects: Set<string>[] = [];
  // Match whole string tokens, including escaped quotes and Unicode escapes.
  for (const [token, string, colon] of text.matchAll(/("(?:[^"\\]|\\[\s\S])*")([ \t\r\n]*:)?|[{}]/g)) {
    if (token === '{') objects.push(new Set());
    else if (token === '}') objects.pop();
    else if (colon) {
      const key: string = JSON.parse(string), keys = objects.at(-1);
      if (keys?.has(key)) throw Error('Duplicate cover pack key');
      keys?.add(key);
    }
  }
  return JSON.parse(text);
}

export async function readCoverPack(entries: Entry[], ids: string[]): Promise<Map<string,string>> {
  const result = new Map<string,string>();
  const packs = entries.filter(e=>e.path===COVER_PACK_FILE);
  if (packs.length!==1 || packs[0].file.size>METADATA_MAX_BYTES) return result;
  try {
    const raw = parseUniqueJson((await packs[0].file.text()).replace(/^\uFEFF/, ''));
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
      const url=await pngUrl(data);
      if (!url || repeated.has(url)) continue;
      const previous=seenImages.get(url);
      if (previous) { result.delete(previous); repeated.add(url); continue; }
      seenImages.set(url,id);
      result.set(id,url);
    }
    return result;
  } catch { return new Map(); }
}
