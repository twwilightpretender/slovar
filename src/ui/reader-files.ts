export function decodeReaderText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let encoding = 'utf-8';
  if ((bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0 && bytes[3] === 0) ||
      (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0xfe && bytes[3] === 0xff)) {
    throw new Error('UTF-32');
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
  else if (bytes.length >= 4 && bytes.length % 2 === 0) {
    // Detect BOM-less UTF-16 when ASCII-range code units make byte order clear.
    const pairs = Math.min(bytes.length / 2, 2048);
    let even = 0, odd = 0;
    for (let i = 0; i < pairs * 2; i += 2) {
      if (!bytes[i]) even++;
      if (!bytes[i + 1]) odd++;
    }
    if (even > pairs / 3 && odd === 0) encoding = 'utf-16be';
    else if (odd > pairs / 3 && even === 0) encoding = 'utf-16le';
  }
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (text.startsWith('%PDF-') || /[\u0000-\u0008\u000b\u000e-\u001f]/u.test(text)) throw new Error('Non-TXT input');
  return text;
}

export interface ReaderDocument { id: string; title: string; author?:string; source?:string }
export interface ReaderLibrary { active: string; documents: ReaderDocument[] }

export const libraryKey = 'reader-library-v1';
export const defaultLibrary: ReaderLibrary = { active: 'legacy', documents: [{ id: 'legacy', title: 'Текст для чтения' }] };
export const textKey = (id: string) => id === 'legacy' ? 'reader-text-v1' : 'reader-text-v1:' + id;
export const viewKey = (id: string) => id === 'legacy' ? 'reader-view-v1' : 'reader-view-v1:' + id;

export function parseReaderLibrary(raw: string | null): ReaderLibrary {
  if (raw === null) return defaultLibrary;
  const value = JSON.parse(raw) as ReaderLibrary;
  if (!Array.isArray(value?.documents) || !value.documents.every(doc =>
    typeof doc?.title === 'string' && typeof doc?.id === 'string' &&
    (doc.author === undefined || typeof doc.author === 'string') &&
    (doc.source === undefined || typeof doc.source === 'string') &&
    /^(?:legacy|[0-9a-f-]{36})$/.test(doc.id)) ||
    new Set(value.documents.map(doc => doc.id)).size !== value.documents.length ||
    !value.documents.some(doc => doc.id === value.active)) throw new Error('Invalid reader library');
  return value;
}
