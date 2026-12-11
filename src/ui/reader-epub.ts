import {tr} from './locale';
// EPUB text import. No archive member is mounted as HTML or requested over HTTP.
const MAX_FILE=100*1024*1024, MAX_MEMBER=8*1024*1024, MAX_TEXT=20*1024*1024;
const PART_LENGTH=60000, MAX_PARTS=1200;
type Member={offset:number;packed:number;size:number;method:number;crc:number;flags:number};
export interface BookPart { title:string; chapter:string; path:string; part:number; totalParts:number; text:string; page?:number; pageLabel?:string }
export interface ImportedBook { title:string; author?:string; language?:string; parts:BookPart[]; format?:'epub'|'pdf' }
function fail(s:string):never{throw new Error(s)}
const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const utf8=new TextDecoder('utf-8',{fatal:true});
const bytes=async(f:Blob,a:number,b:number)=>{
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<a||b>f.size)fail(tr('Повреждённый архив EPUB.'));
  return new Uint8Array(await f.slice(a,b).arrayBuffer());
};
function crc32(data:Uint8Array){
  let crc=-1;
  for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^-1)>>>0;
}
function archivePath(name:string){
  if(!name||name.startsWith('/')||name.includes('\\')||/[\u0000-\u001f]/u.test(name)||name.split('/').some(s=>s==='.'||s==='..'||!s))fail(tr('Недопустимый путь внутри EPUB.'));
  return name;
}
function hrefPath(base:string,href:string):string{
  const path=href.split(/[?#]/,1)[0];
  if(!path)return base;
  if(path.startsWith('/')||/^[a-z][a-z0-9+.-]*:/i.test(path)||path.includes('\\'))fail(tr('Внешняя или абсолютная ссылка в EPUB.'));
  const result=base.split('/').slice(0,-1);
  for(const raw of path.split('/')){
    const p=decodeURIComponent(raw);
    if(p.includes('/')||p.includes('\\')||/[\u0000-\u001f]/u.test(p))fail(tr('Недопустимый путь EPUB.'));
    if(p==='..'){if(!result.length)fail(tr('Путь за пределами EPUB.'));result.pop();}
    else if(p&&p!=='.')result.push(p);
  }
  return archivePath(result.join('/'));
}
class EpubZip{
  private constructor(private file:Blob,private members:Map<string,Member>,private directory:number){}
  static async open(file:Blob,check:()=>void){
    if(file.size<22||file.size>MAX_FILE)fail(tr('EPUB должен быть не больше 100 МиБ.'));
    const tail=await bytes(file,Math.max(0,file.size-65557),file.size),v=view(tail);
    check();
    let pos=tail.length-22;
    while(pos>=0&&(v.getUint32(pos,true)!==0x06054b50||pos+22+v.getUint16(pos+20,true)!==tail.length))pos--;
    if(pos<0)fail(tr('Не найден каталог ZIP.'));
    const count=v.getUint16(pos+10,true),length=v.getUint32(pos+12,true),offset=v.getUint32(pos+16,true);
    if(v.getUint16(pos+4,true)||v.getUint16(pos+6,true)||v.getUint16(pos+8,true)!==count||count>10000||length>8*1024*1024||offset+length>file.size-tail.length+pos)fail(tr('Многотомный ZIP, ZIP64 или слишком большой каталог не поддерживается.'));
    const cd=await bytes(file,offset,offset+length),d=view(cd),members=new Map<string,Member>();
    check();
    let p=0;
    for(let i=0;i<count;i++){
      if(p+46>cd.length||d.getUint32(p,true)!==0x02014b50)fail(tr('Повреждённый каталог ZIP.'));
      const nl=d.getUint16(p+28,true),el=d.getUint16(p+30,true),cl=d.getUint16(p+32,true),end=p+46+nl+el+cl;
      if(end>cd.length||d.getUint16(p+34,true)!==0)fail(tr('Повреждённый каталог ZIP.'));
      const name=utf8.decode(cd.subarray(p+46,p+46+nl));
      if(!name.endsWith('/')){
        const key=archivePath(name);
        if(members.has(key))fail(tr('Повторяющийся путь в EPUB.'));
        members.set(key,{flags:d.getUint16(p+8,true),method:d.getUint16(p+10,true),crc:d.getUint32(p+16,true),packed:d.getUint32(p+20,true),size:d.getUint32(p+24,true),offset:d.getUint32(p+42,true)});
      }
      p=end;
    }
    return new EpubZip(file,members,offset);
  }
  has(name:string){return this.members.has(name);}
  async read(name:string){
    const e=this.members.get(name);
    if(!e)throw new Error(tr('В EPUB нет файла: ')+name);
    if(e.flags&1)fail(tr('Зашифрованный EPUB не поддерживается.'));
    if(e.size>MAX_MEMBER||e.packed>MAX_MEMBER||![0,8].includes(e.method))fail(tr('Слишком большой или неподдерживаемый раздел EPUB.'));
    const h=view(await bytes(this.file,e.offset,e.offset+30));
    if(h.getUint32(0,true)!==0x04034b50||h.getUint16(8,true)!==e.method||(h.getUint16(6,true)&1))fail(tr('Повреждённый раздел EPUB.'));
    const nl=h.getUint16(26,true),start=e.offset+30+nl+h.getUint16(28,true);
    if(utf8.decode(await bytes(this.file,e.offset+30,e.offset+30+nl))!==name||start+e.packed>this.directory)fail(tr('Несогласованный каталог EPUB.'));
    const raw=await bytes(this.file,start,start+e.packed);
    let data:Uint8Array;
    if(e.method===0)data=raw;
    else{
      const stream=new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const out=new Uint8Array(e.size);let used=0;
      try{
        for(;;){const {done,value}=await stream.read();if(done)break;
          if(used+value.length>out.length){await stream.cancel();fail(tr('Превышен размер раздела EPUB.'));}
          out.set(value,used);used+=value.length;
        }
      }finally{stream.releaseLock();}
      if(used!==out.length)fail(tr('Неверный размер раздела EPUB.'));
      data=out;
    }
    if(data.length!==e.size||crc32(data)!==e.crc)fail(tr('Контрольная сумма раздела EPUB не совпадает.'));
    return data;
  }
}
function xml(data:Uint8Array):Document{
  // Reject internal/external entity declarations. Common XHTML doctype is not needed.
  let s:string;
  if(data[0]===0xff&&data[1]===0xfe)s=new TextDecoder('utf-16le',{fatal:true}).decode(data);
  else if(data[0]===0xfe&&data[1]===0xff)s=new TextDecoder('utf-16be',{fatal:true}).decode(data);
  else s=utf8.decode(data);
  if(/<!ENTITY/i.test(s)||/<!DOCTYPE[^>]*\[/i.test(s))fail(tr('XML с объявлениями сущностей не поддерживается.'));
  s=s.replace(/<!DOCTYPE[^>]*>/gi,'');
  // EPUB 2 often uses XHTML named entities from its external DTD. Resolve
  // only isolated HTML entity names, never load the DTD or parse book HTML.
  const decoder=document.createElement('textarea'),entities=new Map<string,string>();
  s=s.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|&[A-Za-z][A-Za-z0-9]{1,39};/g,entity=>{
    if(!entity.startsWith('&')||['&amp;','&lt;','&gt;','&quot;','&apos;'].includes(entity))return entity;
    if(entities.has(entity))return entities.get(entity)!;
    decoder.innerHTML=entity;
    const value=decoder.value;
    const encoded=value===entity||value.endsWith(';')?entity:Array.from(value,c=>'&#'+c.codePointAt(0)+';').join('');
    entities.set(entity,encoded);return encoded;
  });
  const doc=new DOMParser().parseFromString(s,'application/xml');
  if(doc.getElementsByTagNameNS('*','parsererror').length)fail(tr('Не удалось прочитать XML/XHTML EPUB.'));
  return doc;
}
const all=(root:Document|Element,name:string)=>Array.from(root.getElementsByTagNameNS('*',name));
const first=(root:Document|Element,name:string)=>all(root,name)[0];
const label=(s:string|null|undefined)=>s?.replace(/\s+/g,' ').trim().slice(0,240)||'';
const block=new Set(['p','div','section','article','aside','blockquote','li','dt','dd','h1','h2','h3','h4','h5','h6','tr','pre','address','figure','figcaption','header','footer','hr']);
const skip=new Set(['script','style','head','svg','math','iframe','object','embed','audio','video','noscript','form','nav']);
function chapterText(body:Element){
  const out:string[]=[];
  // Iterate without recursive calls: untrusted XML may have deeply nested elements.
  const stack:{node:Node;exit:boolean;pre:boolean}[]=[{node:body,exit:false,pre:false}];
  while(stack.length){
    const {node,exit,pre}=stack.pop()!;
    if(node.nodeType===3||node.nodeType===4){out.push(pre?(node.nodeValue||''):(node.nodeValue||'').replace(/[\t\r\n ]+/g,' '));continue;}
    if(node.nodeType!==1)continue;
    const el=node as Element,tag=el.localName.toLowerCase();
    if(skip.has(tag)||el.hasAttribute('hidden'))continue;
    if(exit){if(block.has(tag))out.push('\n\n');else if(tag==='td'||tag==='th')out.push(' ');continue;}
    if(tag==='br'){out.push('\n');continue;}
    if(tag==='img'){const alt=el.getAttribute('alt');if(alt)out.push(' '+alt+' ');continue;}
    if(block.has(tag))out.push('\n\n');
    stack.push({node,exit:true,pre});
    const children=Array.from(node.childNodes);
    for(let i=children.length-1;i>=0;i--)stack.push({node:children[i],exit:false,pre:pre||tag==='pre'});
  }
  return out.join('').replace(/[ \t]+\n/g,'\n').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
export function splitBookText(text:string,max=PART_LENGTH):string[]{
  if(max<100)throw new Error('Invalid part size');
  const parts:string[]=[];let start=0;
  while(start<text.length){
    let end=Math.min(text.length,start+max);
    if(end<text.length){
      const paragraph=text.lastIndexOf('\n\n',end-2);
      const space=text.lastIndexOf(' ',end-1);
      if(paragraph>start+max/2)end=paragraph+2;
      else if(space>start+max/2)end=space+1;
      if(/[\ud800-\udbff]/u.test(text[end-1]))end--;
    }
    parts.push(text.slice(start,end));start=end;
  }
  return parts;
}
export async function importEpub(file:File,check:()=>void=()=>{}):Promise<ImportedBook>{
  check();
  const zip=await EpubZip.open(file,check);
  const read=async(path:string)=>{check();const data=await zip.read(path);check();return data;};
  if(utf8.decode(await read('mimetype')).trim()!=='application/epub+zip')fail(tr('Это не EPUB.'));
  if(zip.has('META-INF/encryption.xml')){
    const enc=xml(await read('META-INF/encryption.xml'));
    for(const entry of all(enc,'EncryptionMethod')){
      const alg=entry.getAttribute('Algorithm');
      // Obfuscated fonts are irrelevant to a text-only reader.
      if(alg!=='http://www.idpf.org/2008/embedding'&&alg!=='http://ns.adobe.com/pdf/enc#RC')fail(tr('EPUB с DRM не поддерживается.'));
    }
  }
  const container=xml(await read('META-INF/container.xml'));
  const opf=archivePath(first(container,'rootfile')?.getAttribute('full-path')||'');
  const packageDoc=xml(await read(opf));
  const metadata=first(packageDoc,'metadata'),manifest=first(packageDoc,'manifest'),spine=first(packageDoc,'spine');
  if(!metadata||!manifest||!spine)throw new Error(tr('Неполный OPF EPUB.'));
  const title=label(first(metadata,'title')?.textContent)||file.name.replace(/\.epub$/i,'');
  const author=all(metadata,'creator').map(e=>label(e.textContent)).filter(Boolean).join('; ').slice(0,500);
  const language=label(first(metadata,'language')?.textContent).toLowerCase();
  const items=new Map(all(manifest,'item').map(e=>[e.getAttribute('id')||'',e]));
  const toc=new Map<string,string>();
  const nav=[...items.values()].find(e=>e.getAttribute('properties')?.split(/\s+/).includes('nav'));
  if(nav){
    const navPath=hrefPath(opf,nav.getAttribute('href')||'');
    const doc=xml(await read(navPath));
    const section=all(doc,'nav').find(e=>e.getAttributeNS('http://www.idpf.org/2007/ops','type')?.split(/\s+/).includes('toc')||e.getAttribute('role')==='doc-toc');
    if(section)for(const a of all(section,'a')){
      const href=a.getAttribute('href'),name=label(a.textContent);if(!href||!name)continue;
      try{const p=hrefPath(navPath,href);if(!toc.has(p))toc.set(p,name);}catch{/* ignore external navigation links */}
    }
  }else{
    const ncx=items.get(spine.getAttribute('toc')||'')||[...items.values()].find(e=>e.getAttribute('media-type')==='application/x-dtbncx+xml');
    if(ncx){
      const p=hrefPath(opf,ncx.getAttribute('href')||''),doc=xml(await read(p));
      for(const point of all(doc,'navPoint')){
        const href=first(point,'content')?.getAttribute('src'),name=label(first(point,'navLabel')?.textContent);
        if(href&&name)try{const target=hrefPath(p,href);if(!toc.has(target))toc.set(target,name);}catch{/* external link */}
      }
    }
  }
  const parts:BookPart[]=[];let total=0,number=0,sourceBytes=0;
  for(const ref of all(spine,'itemref')){
    check();
    if(ref.getAttribute('linear')==='no')continue;
    const item=items.get(ref.getAttribute('idref')||'');
    if(!item||item.getAttribute('media-type')!=='application/xhtml+xml')fail(tr('В EPUB есть неподдерживаемая часть основного текста.'));
    const path=hrefPath(opf,item.getAttribute('href')||'');
    const data=await read(path);sourceBytes+=data.length;
    if(sourceBytes>MAX_TEXT*3)fail(tr('Слишком большой объём XHTML.'));
    const doc=xml(data),body=first(doc,'body');
    if(!body)fail(tr('В главе EPUB нет body.'));
    const text=chapterText(body);
    if(!text)continue;
    total+=text.length;
    if(total>MAX_TEXT)fail(tr('Превышен лимит текста EPUB (20 млн символов).'));
    number++;
    const chapter=toc.get(path)||label(first(body,'h1')?.textContent)||label(first(body,'h2')?.textContent)||tr('Раздел ')+number;
    const chunks=splitBookText(text);
    for(let i=0;i<chunks.length;i++)parts.push({title:chapter+(chunks.length>1?' · '+(i+1)+'/'+chunks.length:''),chapter,path,part:i+1,totalParts:chunks.length,text:chunks[i]});
    if(parts.length>MAX_PARTS)fail(tr('Слишком много разделов EPUB.'));
  }
  if(!parts.length)fail(tr('В EPUB нет читаемого текста. Иллюстрации и сканы пока не поддерживаются.'));
  return {title,author:author||undefined,language:language||undefined,parts};
}
