import { Unsupported } from './types';

/** Файл как набор байт с произвольным доступом (обычный, dictzip или целиком распакованный gzip). */
export interface Bytes {
  readAhead?(on: boolean): void;
  size: number; // размер распакованных данных
  read(start: number, end: number): Promise<Uint8Array>;
  /** Весь распакованный поток подряд (для разбора индекса). */
  stream(): ReadableStream<Uint8Array>;
}

export const slice = async (f: Blob, a: number, b: number) => new Uint8Array(await f.slice(a, b).arrayBuffer());

async function inflate(data: Uint8Array, format: 'deflate' | 'deflate-raw' | 'gzip'): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export const inflateZlib = (d: Uint8Array) => inflate(d, 'deflate');
export const inflateRaw = (d: Uint8Array) => inflate(d, 'deflate-raw');

/** Decode a resource into its verified-size buffer; abort on actual output overflow. */
export async function inflateRawExact(data: Uint8Array, size: number, limit: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(size) || size < 0 || size > limit) throw new Error('ZIP resource exceeds limit');
  const output = new Uint8Array(size);
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let at = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (value.length > size-at) throw new Error('ZIP resource expanded beyond declared size');
      output.set(value,at); at += value.length;
    }
    if(at!==size)throw new Error('ZIP resource length mismatch');
    return output;
  } finally {
    try { await reader.cancel(); } catch { /* decoder already failed */ }
    reader.releaseLock();
  }
}


class Plain implements Bytes {
  ahead = false; // при просмотре всех статей подряд читаем окнами по 8 МБ
  private win?: { start: number; data: Uint8Array };
  constructor(private f: File) {}
  get size() { return this.f.size; }
  async read(a: number, b: number): Promise<Uint8Array> {
    if (!this.ahead) return slice(this.f, a, b);
    const w = this.win;
    if (w && a >= w.start && b <= w.start + w.data.length) return w.data.subarray(a - w.start, b - w.start);
    const data = await slice(this.f, a, Math.min(this.f.size, a + Math.max(b - a, 8 << 20)));
    this.win = { start: a, data };
    return data.subarray(0, b - a);
  }
  readAhead(on: boolean) { this.ahead = on; if (!on) this.win = undefined; }
  stream() { return this.f.stream() as ReadableStream<Uint8Array>; }
}

/** gzip без таблицы dictzip: распаковывается один раз целиком (годится для небольших .idx.gz/.syn.gz). */
class WholeGzip implements Bytes {
  private data?: Promise<Uint8Array>;
  constructor(private f: File, public size: number) {}
  private async decode(){
    // Decompress directly into the final buffer. Never allocate a full
    // extra compressed copy or trust a corrupt footer to grow that buffer.
    const reader=this.stream().getReader();
    let at=0;
    try{
      const data=new Uint8Array(this.size);
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if(value.length>this.size-at)throw new Unsupported('Invalid gzip length');
        data.set(value,at);at+=value.length;
      }
      if(at!==this.size)throw new Unsupported('Truncated gzip data');
      return data;
    }finally{
      try{await reader.cancel();}catch{/* decoder already failed */}
      reader.releaseLock();
    }
  }
  private all() { return this.data??=this.decode(); }
  async read(a: number, b: number) { return (await this.all()).subarray(a, b); }
  stream() {
    return this.f.stream().pipeThrough(new DecompressionStream('gzip')) as ReadableStream<Uint8Array>;
  }
}

/** dictzip: gzip, в заголовке которого лежит таблица независимо сжатых кусков (поле «RA»). */
class DictZip implements Bytes {
  private cache = new Map<number, Uint8Array>();
  constructor(
    private f: File,
    public size: number,
    private dataStart: number,
    private chlen: number,
    private cum: Float64Array, // начало каждого куска в сжатом потоке, n+1
  ) {}

  private async chunk(i: number, raw: Uint8Array): Promise<Uint8Array> {
    const hit = this.cache.get(i);
    if (hit) return hit;
    const last = i === this.cum.length - 2;
    let out: Uint8Array;
    // куски кончаются Z_FULL_FLUSH, у распаковщика нет финального блока: добавляем пустой финальный
    const sealed = new Uint8Array(raw.length + 5);
    sealed.set(raw);
    sealed.set([1, 0, 0, 255, 255], raw.length);
    try {
      out = await inflate(last ? raw : sealed, 'deflate-raw');
    } catch {
      out = await inflate(last ? sealed : raw, 'deflate-raw');
    }
    this.cache.set(i, out);
    if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value!);
    return out;
  }

  async read(a: number, b: number): Promise<Uint8Array> {
    b = Math.min(b, this.size);
    if (b <= a) return new Uint8Array(0);
    const c0 = Math.floor(a / this.chlen), c1 = Math.floor((b - 1) / this.chlen);
    const parts: Uint8Array[] = [];
    // Most sequential articles stay within a cached dictzip chunk. Do not
    // fetch its compressed bytes again just to find a cache hit.
    if (c0 === c1) {
      const hit = this.cache.get(c0);
      if (hit) return hit.subarray(a - c0 * this.chlen, b - c0 * this.chlen);
    }
    let c = c0;
    while (c <= c1) {
      const hit = this.cache.get(c);
      if (hit) { parts.push(hit); c++; continue; }
      const start = c;
      while (c <= c1 && !this.cache.has(c)) c++;
      const comp = await slice(this.f, this.dataStart + this.cum[start], this.dataStart + this.cum[c]);
      for (let i = start; i < c; i++) {
        const raw = comp.subarray(this.cum[i] - this.cum[start], this.cum[i + 1] - this.cum[start]);
        parts.push(await this.chunk(i, raw));
      }
    }
    const all = parts.length === 1 ? parts[0] : concat(parts);
    return all.subarray(a - c0 * this.chlen, b - c0 * this.chlen);
  }

  stream() {
    return this.f.stream().pipeThrough(new DecompressionStream('gzip')) as ReadableStream<Uint8Array>;
  }
}

export function concat(a: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of a) { out.set(x, p); p += x.length; }
  return out;
}

export async function openBytes(f: File): Promise<Bytes> {
  const head = await slice(f, 0, Math.min(f.size, 1 << 17));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new Plain(f);
  if(head.length<10||f.size<18)throw new Unsupported('Invalid gzip header');
  const tail = new DataView((await slice(f, f.size - 4, f.size)).buffer);
  const total = tail.getUint32(0, true); // ISIZE: размер распакованных данных (по модулю 2^32)
  const flg = head[3];
  let p = 10;
  let chlen = 0;
  let sizes: number[] | null = null;
  if (flg & 4) {
    const xlen = head[p] | (head[p + 1] << 8);
    p += 2;
    if(p+xlen>head.length)throw new Unsupported('Invalid gzip extra field');
    for (let i = p; i + 4 <= p + xlen; ) {
      const len = head[i + 2] | (head[i + 3] << 8);
      if(i+4+len>p+xlen)throw new Unsupported('Invalid gzip subfield');
      if (head[i] === 0x52 && head[i + 1] === 0x41) { // «RA»
        if(len<6)throw new Unsupported('Invalid dictzip table');
        chlen = head[i + 6] | (head[i + 7] << 8);
        const cnt = head[i + 8] | (head[i + 9] << 8);
        if(!chlen||!cnt||6+2*cnt>len)throw new Unsupported('Invalid dictzip chunk count');
        sizes = [];
        for (let k = 0; k < cnt; k++) sizes.push(head[i + 10 + 2 * k] | (head[i + 11 + 2 * k] << 8));
      }
      i += 4 + len;
    }
    p += xlen;
  }
  const skipString=()=>{while(p<head.length&&head[p]!==0)p++;if(p>=head.length)throw new Unsupported('Unterminated gzip header');p++;};
  if (flg & 8) skipString();
  if (flg & 16) skipString();
  if (flg & 2) p += 2;
  if(p>head.length||p>f.size-8)throw new Unsupported('Invalid gzip header');
  if (!sizes || !chlen) return new WholeGzip(f, total);
  if (p >= head.length) throw new Unsupported('слишком длинный заголовок dictzip');
  const cum = new Float64Array(sizes.length + 1);
  for (let i = 0; i < sizes.length; i++) cum[i + 1] = cum[i] + sizes[i];
  if(sizes.some(n=>n<=0)||cum[cum.length-1]>f.size-p-8)throw new Unsupported('Invalid dictzip chunk bounds');
  return new DictZip(f, total, p, chlen, cum);
}

/** Читает поток кусками; callback получает кусок. */
export async function eachChunk(s: ReadableStream<Uint8Array>, fn: (c: Uint8Array) => void | Promise<void>) {
  const r = s.getReader();
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    await fn(value);
  }
}
