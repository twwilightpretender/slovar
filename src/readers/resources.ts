import { slice, inflateRawExact } from './bytes';

export interface Resource {
  mime: string;
  data: Uint8Array;
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml',
  webp: 'image/webp', ico: 'image/x-icon', css: 'text/css', js: 'text/javascript',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', spx: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
};
export const mimeOf = (name: string): string => MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

/** Имя ресурса из статьи → ключ поиска: без регистра, с «/», без file://, ./ и ведущего «/» или «~/». */
export function normName(name: string): string {
  let n = name.trim();
  try { n = decodeURIComponent(n); } catch { /* уже раскодировано */ }
  n = n.split(String.fromCharCode(92)).join('/').replace(/^file:\/+/i, '').replace(/[?#].*$/, '');
  n = n.replace(/^(\.\/|~\/|\/)+/, '');
  return n.toLowerCase();
}
export const baseName = (n: string) => n.slice(n.lastIndexOf('/') + 1);

/** Набор ресурсов с поиском по полному пути и, если не нашлось, по имени файла. */
export class NameIndex<T> {
  private full = new Map<string, T>();
  private base = new Map<string, T>();
  add(name: string, v: T) {
    const n = normName(name);
    if (!this.full.has(n)) this.full.set(n, v);
    const b = baseName(n);
    if (!this.base.has(b)) this.base.set(b, v);
  }
  exact(name: string): T | undefined { return this.full.get(normName(name)); }
  fallback(name: string): T | undefined { return this.base.get(baseName(normName(name))); }
  get(name: string): T | undefined { return this.exact(name) ?? this.fallback(name); }
  get size() { return this.full.size; }
  names(){return [...this.full.keys()];}
}

/* ---------- ZIP (ресурсы DSL: «*.dsl.files.zip») ---------- */
interface ZipEntry { method: number; csize: number; usize: number; off: number; flags:number; crc:number }
const ZIP_DIRECTORY_LIMIT=128*1024*1024, ZIP_ENTRY_LIMIT=1000000, ZIP_RESOURCE_LIMIT=64*1024*1024;
const inRange=(off:number,size:number,end:number)=>Number.isSafeInteger(off)&&Number.isSafeInteger(size)&&off>=0&&size>=0&&off<=end&&size<=end-off;
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(data:Uint8Array){let c=0xffffffff;for(const b of data)c=(c>>>8)^crcTable[(c^b)&255];return (c^0xffffffff)>>>0;}

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u64 = (d: DataView, p: number) => d.getUint32(p, true) + d.getUint32(p + 4, true) * 4294967296;

export class Zip {
  private index?: Promise<NameIndex<ZipEntry>>;
  private dataEnd=0;
  constructor(private f: File,private resourceLimit=ZIP_RESOURCE_LIMIT) {}

  private load(): Promise<NameIndex<ZipEntry>> {
    return (this.index ??= (async () => {
      const f = this.f;
      const tailLen = Math.min(f.size, 65557);
      const tail = await slice(f, f.size - tailLen, f.size);
      const t = dv(tail);
      let e=tail.length-22;
      while(e>=0&&(t.getUint32(e,true)!==0x06054b50||e+22+t.getUint16(e+20,true)!==tail.length))e--;
      if(e<0)throw new Error('Invalid ZIP end record');
      if(t.getUint16(e+4,true)!==0||t.getUint16(e+6,true)!==0)throw new Error('Multi-disk ZIP unsupported');
      let count=t.getUint16(e+10,true),cdSize=t.getUint32(e+12,true),cdOff=t.getUint32(e+16,true);
      let directoryEnd=f.size-tailLen+e;
      if(cdOff===0xffffffff||cdSize===0xffffffff||count===0xffff){
        const loc=e-20;
        if(loc<0||t.getUint32(loc,true)!==0x07064b50||t.getUint32(loc+4,true)!==0||t.getUint32(loc+16,true)!==1)throw new Error('Invalid ZIP64 locator');
        const z=u64(t,loc+8);
        if(!inRange(z,56,f.size-tailLen+loc))throw new Error('Invalid ZIP64 end record bounds');
        const rec=dv(await slice(f,z,z+56));
        if(rec.getUint32(0,true)!==0x06064b50||rec.getUint32(16,true)!==0||rec.getUint32(20,true)!==0||u64(rec,24)!==u64(rec,32))throw new Error('Invalid ZIP64 end record');
        count=u64(rec,32);cdSize=u64(rec,40);cdOff=u64(rec,48);directoryEnd=z;
      }else if(t.getUint16(e+8,true)!==count)throw new Error('Invalid ZIP count');
      if(!Number.isSafeInteger(count)||count>ZIP_ENTRY_LIMIT||cdSize>ZIP_DIRECTORY_LIMIT||!inRange(cdOff,cdSize,directoryEnd)||count*46>cdSize)throw new Error('ZIP directory exceeds bounds');
      this.dataEnd=cdOff;
      const cd=await slice(f,cdOff,cdOff+cdSize);
      const d=dv(cd);
      const utf8 = new TextDecoder('utf-8', { fatal: true });
      const cp = new TextDecoder('windows-1252');
      const idx = new NameIndex<ZipEntry>();
      for (let p=0,i=0;i<count;i++) {
        if(!inRange(p,46,cd.length)||d.getUint32(p,true)!==0x02014b50)throw new Error('Invalid ZIP directory entry');
        const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),crc=d.getUint32(p+16,true);
        let csize = d.getUint32(p + 20, true), usize = d.getUint32(p + 24, true), off = d.getUint32(p + 42, true);
        const nl = d.getUint16(p + 28, true), el = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
        if(!inRange(p,46+nl+el+cl,cd.length))throw new Error('Invalid ZIP entry bounds');
        const nameBytes = cd.subarray(p + 46, p + 46 + nl);
        let name: string;
        try { name = utf8.decode(nameBytes); } catch { name = cp.decode(nameBytes); }
        for (let x = p + 46 + nl, end = x + el; x + 4 <= end; ) { // zip64-поля
          const id = d.getUint16(x, true), sz = d.getUint16(x + 2, true);
          if(x+4+sz>end)throw new Error('Invalid ZIP extra field');
          if (id === 1) {
            let y=x+4;
            const required=8*(Number(usize===0xffffffff)+Number(csize===0xffffffff)+Number(off===0xffffffff));
            if(required>sz)throw new Error('Invalid ZIP64 sizes');
            if (usize === 0xffffffff) { usize = u64(d, y); y += 8; }
            if (csize === 0xffffffff) { csize = u64(d, y); y += 8; }
            if (off === 0xffffffff) off = u64(d, y);
          }
          x += 4 + sz;
        }
        if(!name.endsWith('/'))idx.add(name,{method,csize,usize,off,flags,crc});
        p += 46 + nl + el + cl;
      }
      return idx;
    })());
  }

  async names(){return (await this.load()).names();}
  async read(name: string): Promise<Resource | null> {
    const ent = (await this.load()).get(name);
    if (!ent) return null;
    if((ent.flags&1)||![0,8].includes(ent.method))return null;
    if(ent.usize>this.resourceLimit||ent.csize>ZIP_RESOURCE_LIMIT||!inRange(ent.off,30,this.dataEnd))throw new Error('ZIP resource exceeds bounds');
    const lh=dv(await slice(this.f,ent.off,ent.off+30));
    if(lh.getUint32(0,true)!==0x04034b50||(lh.getUint16(6,true)&1)||lh.getUint16(8,true)!==ent.method)throw new Error('Invalid ZIP local header');
    const start=ent.off+30+lh.getUint16(26,true)+lh.getUint16(28,true);
    if(!inRange(start,ent.csize,this.dataEnd))throw new Error('ZIP resource exceeds file bounds');
    const raw=await slice(this.f,start,start+ent.csize);
    const data=ent.method===0?raw:await inflateRawExact(raw,ent.usize,this.resourceLimit);
    if(data.length!==ent.usize||crc32(data)!==ent.crc)throw new Error('ZIP resource length or CRC mismatch');
    return {mime:mimeOf(name),data};
  }
}
