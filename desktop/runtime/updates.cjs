'use strict';
// Updates replace the isolated renderer only. Electron, preload and privileged
// code are always loaded from the original application installation.
const path=require('node:path');
const fs=require('node:fs/promises');
const {createHash,randomUUID,verify}=require('node:crypto');
const {createGunzip}=require('node:zlib');
const {createReadStream,createWriteStream}=require('node:fs');
const {pipeline}=require('node:stream/promises');
const releaseKey=require('./release-key.cjs');
const version=/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-rc\.([1-9]\d{0,2}))?$/;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function rank(v){
  const parts=typeof v==='string'&&version.exec(v);
  if(!parts||Number(parts[4])>255)return -1n;
  // Match native builds: rc.1 .. rc.255, then final, then the next patch.
  const core=parts.slice(1,4).reduce((n,c)=>n*1000000n+BigInt(c),0n);
  return core*256n+BigInt(parts[4]||256);
}
const maximum=96*1024*1024;
function check(condition){if(!condition)throw Error('Invalid client update');}
function manifest(bytes,key,engine){
  check(bytes.length<512*1024);
  const {payload,signature}=JSON.parse(bytes.toString('utf8'));
  check(typeof payload==='string'&&typeof signature==='string'&&
    verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64')));
  const m=JSON.parse(payload);
  check(m.product==='platinum-renderer-v1'&&m.engine===engine&&rank(engine)>=0n&&rank(m.version)>=rank(engine));
  check(Array.isArray(m.files)&&m.files.length<3000&&/^[a-f0-9]{64}$/.test(m.sha256));
  const names=new Set();
  let total=0,size=0;
  for(const [name,bytes,compressed,digest] of m.files){
    check(typeof name==='string'&&name.split('/').every(part=>/^[\w-][\w.-]*$/.test(part)&&!part.endsWith('.')));
    check(!names.has(name.toLowerCase())&&name!=='sw.js'&&/^[a-f0-9]{64}$/.test(digest));
    names.add(name.toLowerCase());
    check(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=maximum&&Number.isSafeInteger(compressed)&&compressed>0);
    total+=bytes;size+=compressed;
  }
  check(names.has('index.html')&&size<=maximum&&total<=256*1024*1024);
  return {...m,size};
}
// Stage large updates on disk, never concatenate an entire client in RAM.
// Both the signed archive size and each expanded size are enforced in flight.
async function checkedWrite(input,file,size,checksum){
  const hash=createHash('sha256');
  let length=0;
  await pipeline(input,async function*(chunks){
    for await(const data of chunks){
      length+=data.length;check(length<=size);
      hash.update(data);
      yield data;
    }
  },createWriteStream(file,{flags:'wx',mode:0o600}));
  check(length===size&&hash.digest('hex')===checksum);
}
async function fileHash(file){
  const hash=createHash('sha256');
  for await(const data of createReadStream(file))hash.update(data);
  return hash.digest('hex');
}
async function download(url,limit){
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(90000),credentials:'omit'});
  if(!res.ok)throw Error('HTTP '+res.status);
  check(Number(res.headers.get('content-length'))<=limit);
  if(url.endsWith('.pdu'))return res.body;
  const parts=[];
  let size=0;
  for await(const chunk of res.body){
    size+=chunk.length;
    check(size<=limit);parts.push(chunk);
  }
  return Buffer.concat(parts);
}
function updates(profile,engine,bundled,{key=releaseKey,get=download}={}){
  check(rank(engine)>=0n);
  const root=path.join(profile,'Client Updates',engine);
  const url='https://twwilightpretender.github.io/slovar/desktop/updates/'+engine+'/';
  const stateFile=path.join(root,'state.json');
  let state={auto:false},current=engine,trying=false,busy=false;
  async function write(next){
    await fs.mkdir(root,{recursive:true});
    const tmp=stateFile+'.'+randomUUID();
    await fs.writeFile(tmp,JSON.stringify(next),{flag:'wx',flush:true,mode:0o600});
    await fs.rename(tmp,stateFile);
    state=next;
  }
  async function validate(v){
    check(typeof v==='string'&&rank(v)>rank(engine));
    // macOS /var and Windows short paths can alias the profile. Resolve only
    // that trusted prefix, after boot has found state. Links below it still fail.
    const directory=path.join(await fs.realpath(profile),'Client Updates',engine,v);
    const base=path.join(directory,'dist');
    check(path.relative(directory,await fs.realpath(directory))==='');
    const m=manifest(await fs.readFile(path.join(directory,'manifest.json')),key,engine);
    check(m.version===v);
    for(const [name,size,,digest] of m.files){
      const f=path.join(base,name);
      check(path.relative(f,await fs.realpath(f))===''&&(await fs.stat(f)).size===size&&await fileHash(f)===digest);
    }
    const names=(await fs.readdir(base,{recursive:true,withFileTypes:true}));
    check(!names.some(e=>e.isSymbolicLink())&&names.filter(e=>e.isFile()).length===m.files.length);
    check((await fs.readFile(path.join(base,'index.html'),'utf8')).includes('<script>'));
    return base;
  }
  async function boot(){
    try{state=JSON.parse(await fs.readFile(stateFile,'utf8'));check(typeof state.auto==='boolean');}
    catch{state={auto:false};return bundled;}
    // Consume pending before launch. A failed trial never replaces the last
    // working version. The next start uses the prior acknowledged client.
    const pending=state.pending;
    if(pending){
      try{
        await write({...state,pending:null});
        check(rank(pending)>rank(state.active||engine));
        const base=await validate(pending);
        current=pending;trying=true;
        return base;
      }catch{/* fall back to last working client */}
    }
    if(state.active){
      try{const base=await validate(state.active);current=state.active;return base;}
      catch{
        // A bad cached copy must not prevent a verified replacement of the
        // very same release. Keep it on disk for recovery and diagnostics.
        state={auto:state.auto};
        await write(state).catch(()=>{});
      }
    }
    return bundled;
  }
  async function acknowledge(){
    if(!trying)return;
    await write({...state,active:current});
    trying=false;
  }
  const info=()=>({version:current,auto:state.auto,pending:state.pending||null,busy});
  async function run(){
    if(busy||trying)return info();
    busy=true;
    try{
      const data=await get(url+'manifest.json',512*1024);
      const m=manifest(data,key,engine);
      if(rank(m.version)<=rank(state.pending||current))return {...info(),busy:false};
      await fs.mkdir(root,{recursive:true});
      const tmp=await fs.mkdtemp(path.join(root,'.pending-'));
      try{
        const pack=await get(url+m.version+'.pdu',m.size);
        const file=path.join(tmp,'client.pdu');
        await checkedWrite(Buffer.isBuffer(pack)?[pack]:pack,file,m.size,m.sha256);
        let at=0;
        for(const [name,size,length,digest] of m.files){
          const target=path.join(tmp,'dist',name);
          await fs.mkdir(path.dirname(target),{recursive:true});
          await pipeline(createReadStream(file,{start:at,end:at+length-1}),createGunzip(),
            async stream=>checkedWrite(stream,target,size,digest));
          at+=length;
        }
        await fs.unlink(file);
        await fs.writeFile(path.join(tmp,'manifest.json'),data);
        try{await fs.rename(tmp,path.join(root,m.version));}
        catch(error){
          if(!['EEXIST','ENOTEMPTY','EPERM'].includes(error.code))throw error;
          try{await validate(m.version);}
          catch{
            const destination=path.join(root,m.version);
            check((await fs.lstat(destination)).isDirectory());
            const damaged=path.join(root,'.damaged-'+randomUUID());
            await fs.rename(destination,damaged);
            try{await fs.rename(tmp,destination);}
            catch(failure){await fs.rename(damaged,destination).catch(()=>{});throw failure;}
          }
        }
        await write({...state,pending:m.version});
        return {...info(),busy:false};
      }finally{await fs.rm(tmp,{recursive:true,force:true});}
    }finally{busy=false;}
  }
  return {boot,acknowledge,run,info,async toggle(){
    if(!busy&&!trying)await write({...state,auto:!state.auto});
    return info();
  }};
}
module.exports={updates,manifest,rank};
