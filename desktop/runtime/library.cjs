'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const {Readable} = require('node:stream');
const path = require('node:path');
const {observe}=require('./session.cjs');
const {randomUUID} = require('node:crypto');

// Never accept a path from the renderer. Only the native file chooser, a file
// association or a previously chosen directory can introduce a capability.
const dictionary = /\.(mdx|mdd|dsl|dz|gz|ifo|idx|dict|syn|slob|bgl|gls|zip)$/i;
const resource = /\.(css|png|jpe?g|gif|bmp|svg|webp|ico|ttf|otf|woff2?|mp3|wav|ogg|spx|opus)$/i;
const mainFile = /\.(mdx|dsl(?:\.dz)?|ifo|slob|bgl|gls)$/i;
const isBook = name => /\.(txt|epub|pdf)$/i.test(name);
const allowed = name => dictionary.test(name) || resource.test(name) ||
  name === 'Slovar names.json' || name === 'Slovar covers.json';
const identity = st => [String(st.dev), String(st.ino)];
const same = (a,b) => a[0]===b[0] && a[1]===b[1];
const unavailable = () => Error('Не удалось прочитать файл. Подключите папку заново.');
const direct = async file => {
  // A junction or renamed parent must not redirect an existing grant.
  if(path.relative(file,await fs.realpath(file))!=='')throw unavailable();
};
function grant(file,relative,st,table) {
  const token=randomUUID();
  table.set(token,{file,device:identity(st),mtime:st.mtimeMs,size:st.size});
  return {token,path:relative,name:path.basename(file),size:st.size,lastModified:Math.trunc(st.mtimeMs)};
}
async function scan(folder,previous) {
  const table=new Map(), files=[], directories=[];
  const root=await fs.realpath(folder);
  const st=await fs.stat(root);
  if(!st.isDirectory())throw unavailable();
  // Check before traversal as a drive letter can be reused by another disk.
  if(previous&&(previous.root!==root||!same(previous.device,identity(st))))throw unavailable();
  let skipped=0;
  async function visit(dir) {
    await direct(dir);
    const entries=await fs.readdir(dir,{withFileTypes:true});
    directories.push(dir);
    for(const entry of entries){
      const name=entry.name;
      if(name.startsWith('.') || entry.isSymbolicLink() || name.includes('\\'))continue;
      const child=path.join(dir,name);
      try {
        if(entry.isDirectory())await visit(child);
        else if(entry.isFile() && allowed(name)){
          const stat=await fs.lstat(child);
          if(stat.isFile())files.push(grant(child,path.relative(root,child).split(path.sep).join('/'),stat,table));
        }
      } catch(error) {
        if(!['EACCES','EPERM','ENOENT'].includes(error.code))throw error;
        skipped++;
      }
    }
  }
  await visit(root);
  if(!files.some(row=>mainFile.test(row.name)))throw Error('В этой папке не найдено словарей.');
  return {table,root,directories,device:identity(st),info:{name:path.basename(root)||'Словари',files,skipped}};
}
function library(profile,notify) {
  let stop=()=>{},generation=0;
  let previousNames=new Map();
  let activeRoot='';
  function watch(next){
    stop();
    const id=++generation;
    previousNames=new Map(next.info.files.map(f=>[f.path,f.size+'|'+f.lastModified]));
    activeRoot=next.root;
    if(!notify)return;
    const updated=async()=>{
      try{
        const check=await scan(next.root,next);
        if(id!==generation)return;
        if(check.info.files.length!==previousNames.size||check.info.files.some(f=>previousNames.get(f.path)!==f.size+'|'+f.lastModified))notify();
        // Catch files subsequently copied into a newly created empty subdirectory.
        stop();stop=observe(check.directories,updated);
      }catch{if(id===generation)notify();}
    };
    stop=observe(next.directories,updated);
  }
  const bookmark=path.join(profile,'dictionary-folder.json');
  let active=new Map();
  const books=new Map();
  async function select(folder, previous) {
    const next=await scan(folder,previous);
    if(!previous){
      const temp=bookmark+'.'+randomUUID();
      try{
        await fs.writeFile(temp,JSON.stringify({root:next.root,device:next.device}),{flag:'wx',mode:0o600});
        await fs.rename(temp,bookmark);
      }finally{await fs.unlink(temp).catch(()=>{});}
    }
    active=next.table;watch(next);
    return next.info;
  }
  async function resume(){
    let raw;
    try{raw=await fs.readFile(bookmark,'utf8');}catch(error){if(error.code==='ENOENT')return null;throw error;}
    const saved=JSON.parse(raw);
    if(typeof saved.root!=='string'||!path.isAbsolute(saved.root)||!Array.isArray(saved.device))throw unavailable();
    return select(saved.root,saved);
  }
  async function forget(){
    await fs.unlink(bookmark).catch(error=>{if(error.code!=='ENOENT')throw error;});
    active.clear();stop();generation++;activeRoot='';
  }
  async function book(input){
    if(!isBook(input)||!path.isAbsolute(input))throw unavailable();
    const file=await fs.realpath(input);
    const st=await fs.stat(file);
    if(!st.isFile()||!isBook(file))throw unavailable();
    if(st.size>100*1024*1024)throw Error('Для импорта выберите книгу до 100 МиБ.');
    return grant(file,path.basename(file),st,books);
  }
  async function read(token,from,to){
    const row=active.get(token)||books.get(token);
    if(!row)return new Response(null,{status:404});
    const start=Number(from),end=Number(to);
    if(!/^\d+$/.test(from)||!/^\d+$/.test(to)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
       start<0||end>row.size||start>end)return new Response(null,{status:416});
    if(books.has(token)){
      if(start!==0||end!==row.size)return new Response(null,{status:416});
      books.delete(token);
    }
    let file;
    try{
      await direct(row.file);
      file=await fs.open(row.file,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
      const st=await file.stat();
      if(!st.isFile()||!same(row.device,identity(st))||row.mtime!==st.mtimeMs||row.size!==st.size)throw unavailable();
      const headers={'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff',
        'Content-Length':String(end-start),'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'"};
      if(end===start)return new Response(null,{headers});
      const stream=file.createReadStream({start,end:end-1,autoClose:true});
      // Count queued bytes, not chunks, when the worker applies backpressure.
      const body=Readable.toWeb(stream,{strategy:{highWaterMark:1024*1024,size:chunk=>chunk.byteLength}});
      const response=new Response(body,{headers});
      file=undefined; // The stream owns the handle through completion or cancellation.
      return response;
    } catch {return new Response(null,{status:409});}
    finally{await file?.close().catch(()=>{});}
  }
  return {select,resume,forget,book,read,current:()=>activeRoot,close:()=>{generation++;stop();}};
}
module.exports={library,isBook,allowed};
