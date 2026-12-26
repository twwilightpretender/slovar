// Local administration only. Use SQLite's online backup API to include
// committed WAL pages. Never touch the live database during restore.
import {DatabaseSync,backup} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createReadStream,constants} from 'node:fs';
import {lstat,readFile,writeFile,mkdir,mkdtemp,readdir,link,copyFile,rm,open,realpath,rmdir,unlink} from 'node:fs/promises';
import {join,resolve,dirname,basename,relative,isAbsolute,sep} from 'node:path';
import {frame} from './relay.mjs';

const file='snapshot.sqlite',metadata='manifest.json';
const format='platinum-relay-v1';
const id=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function requireValue(value,message='Invalid relay snapshot'){if(!value)throw Error(message);}
async function directory(path){
  const info=await lstat(path);
  requireValue(info.isDirectory(),'Expected a real directory');
}
async function regular(path){
  const info=await lstat(path);
  requireValue(info.isFile()&&info.nlink===1,'Expected a regular file');
  return info.size;
}
async function checksum(path){
  const hash=createHash('sha256');
  for await(const part of createReadStream(path))hash.update(part);
  return hash.digest('hex');
}
function inspectLayout(db){
  db.exec('PRAGMA trusted_schema=OFF');
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all();
  requireValue(tables.map(r=>r.name).join(',')==='changes,members,tickets');
  requireValue(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type NOT IN ('table','index')").get());
  // integrity_check alone accepts a database missing a uniqueness constraint
  // or using a different column order for positional INSERT statements.
  const columns=db.prepare('SELECT name,type,pk FROM pragma_table_xinfo(?) ORDER BY cid');
  const indexes=db.prepare('SELECT name FROM pragma_index_list(?) WHERE "unique"=1 AND partial=0');
  const fields=db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno');
  function shape(table,names,keys){
    const list=columns.all(table);
    requireValue(list.map(c=>c.name).join(',')===names&&list.every((c,i)=>
      c.pk===Number(i===0)&&c.type===(['seq','conflict','expires'].includes(c.name)?'INTEGER':'TEXT')));
    const unique=indexes.all(table).map(i=>fields.all(i.name).map(c=>c.name).join(','));
    requireValue(keys.length===unique.length&&keys.every(k=>unique.includes(k)));
  }
  shape('changes','seq,account,device,op,object,parent,payload,conflict',['account,op']);
  shape('members','id,account,name,token,role,ticket,expires,wrapped',['id','token']);
  shape('tickets','hash,account,role,expires',['hash']);
}
function inspect(db){
  inspectLayout(db);
  requireValue(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
  const count=sql=>db.prepare('SELECT count(*) AS n FROM '+sql).get().n;
  requireValue(count("members WHERE role='owner'")===1,'One registered owner is required');
  const {account}=db.prepare("SELECT account FROM members WHERE role='owner'").get();
  requireValue(id(account)&&!count('tickets'));
  for(const row of db.prepare('SELECT * FROM members').iterate()){
    requireValue(row.account===account&&id(row.id)&&id(row.token)&&row.wrapped===null&&
      row.ticket===null&&row.expires===0&&['owner','member'].includes(row.role)&&
      typeof row.name==='string'&&row.name.length>0&&row.name.length<=48&&!/[\x00-\x1f\x7f]/.test(row.name));
  }
  let events=0;
  const heads=new Map();
  for(const row of db.prepare('SELECT * FROM changes ORDER BY seq').iterate()){
    frame(row);
    events++;
    requireValue(row.account===account&&id(row.device)&&row.seq===events);
    // Match the relay's rule. A conflicting change never advances the head.
    const previous=heads.get(row.object)??null;
    requireValue(row.conflict===Number(row.parent!==previous),'Invalid relay history');
    if(!row.conflict)heads.set(row.object,row.op);
  }
  return {events,devices:count('members')};
}
function clean(path,ownerOnly=false){
  const db=new DatabaseSync(path);
  try{
    inspectLayout(db);
    db.exec(`PRAGMA journal_mode=DELETE;
      PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
      DELETE FROM tickets;
      DELETE FROM members WHERE role='pending' OR wrapped IS NOT NULL;
      UPDATE members SET ticket=NULL,expires=0;
    `);
    if(ownerOnly)db.exec("DELETE FROM members WHERE role!='owner'");
    db.exec('VACUUM');
    return inspect(db);
  }finally{db.close();}
}
export async function verifyServer(folder,{sha256}={}){
  if(sha256!==undefined)requireValue(typeof sha256==='string'&&id(sha256.toLowerCase()),'Expected a SHA-256 value');
  await directory(folder);
  const items=(await readdir(folder)).filter(name=>name!=='.DS_Store'&&name!=='desktop.ini');
  requireValue(items.length===2&&items.includes(file)&&items.includes(metadata),'Expected an intact snapshot directory');
  const path=join(folder,file),meta=join(folder,metadata);
  requireValue(await regular(meta)<4096);
  const m=JSON.parse(await readFile(meta,'utf8'));
  requireValue(m?.format===format&&typeof m.created==='string'&&Number.isFinite(Date.parse(m.created))&&
    new Date(m.created).toISOString()===m.created&&id(m.sha256),'Invalid relay manifest');
  if(sha256!==undefined)requireValue(m.sha256===sha256.toLowerCase(),'Snapshot differs from saved SHA-256');
  requireValue(m.bytes===await regular(path)&&m.sha256===await checksum(path),'Snapshot checksum mismatch');
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const result=inspect(db);
    requireValue(m.events===result.events&&m.devices===result.devices);
    return {...result,sha256:m.sha256};
  }finally{db.close();}
}
async function syncDirectory(path){
  if(process.platform==='win32')return;
  const handle=await open(path,'r');
  try{await handle.sync();}
  catch(error){
    // Some volumes support fsync for regular files only.
    if(!['EINVAL','ENOTSUP','EOPNOTSUPP'].includes(error.code))throw error;
  }
  finally{await handle.close();}
}
async function sameFile(path,original){
  const current=await lstat(path,{bigint:true});
  return current.dev===original.dev&&current.ino===original.ino;
}
async function produce(source,target,restore,run){
  // Creating a child in a snapshot would make the original unverifiable.
  // Resolve parent aliases first, before creating anything.
  const parent=await realpath(dirname(target));
  const offset=relative(await realpath(source),join(parent,basename(target)));
  requireValue(isAbsolute(offset)||offset==='..'||offset.startsWith('..'+sep),'Destination must be outside the source directory');
  // Reserve a fresh directory, or accept an explicitly empty restore target.
  let created=false;
  try{await mkdir(target,{mode:0o700});created=true;}
  catch(error){
    if(!restore||error.code!=='EEXIST')throw error;
    await directory(target);
    const info=await lstat(target);
    requireValue(process.platform==='win32'||(info.mode&0o077)===0,'Restore target needs private permissions (0700)');
  }
  const original=await lstat(target,{bigint:true});
  const published=[];
  let stage;
  try{
    requireValue((await readdir(target)).length===0,'Destination must be empty');
    stage=await mkdtemp(join(target,'.preparing-'));
    const result=await run(stage);
    const names=restore?['relay.sqlite']:[file,metadata];
    for(const name of names){
      const path=join(stage,name);
      const handle=await open(path,'r+');
      try{
        if(process.platform!=='win32')await handle.chmod(0o600);
        await handle.sync();
      }finally{await handle.close();}
    }
    if(created)await syncDirectory(parent);
    const items=await readdir(target);
    requireValue(await sameFile(target,original)&&items.length===1&&join(target,items[0])===stage,'Directory changed during preparation');
    for(const name of names){
      // An exclusive hard link cannot replace another process's file.
      const path=join(stage,name),out=join(target,name);
      const info=await lstat(path,{bigint:true});
      await link(path,out);
      published.push({out,info});
    }
    await syncDirectory(target);
    await rm(stage,{recursive:true});
    stage=null;
    await syncDirectory(target);
    return result;
  }catch(error){
    // Roll back our own links only. Keep the original error, any competing
    // writer's files and any pre-existing empty restore directory intact.
    if(await sameFile(target,original).catch(()=>false)){
      for(const {out,info} of published.reverse()){
        if(await sameFile(out,info).catch(()=>false))await unlink(out).catch(()=>{});
      }
      if(stage)await rm(stage,{recursive:true,force:true}).catch(()=>{});
      if(created)await rmdir(target).catch(()=>{});
    }
    throw error;
  }
}
export async function backupServer(sourceFolder,snapshotFolder){
  const source=resolve(sourceFolder),target=resolve(snapshotFolder);
  await directory(source);
  const live=join(source,'relay.sqlite');
  await regular(live);
  return produce(source,target,false,async stage=>{
    const path=join(stage,file);
    const db=new DatabaseSync(live,{readOnly:true,timeout:5000});
    try{await backup(db,path,{rate:128});}finally{db.close();}
    const result=clean(path);
    const manifest={format,created:new Date().toISOString(),...result,
      bytes:await regular(path),sha256:await checksum(path)};
    await writeFile(join(stage,metadata),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
    return verifyServer(stage);
  });
}
export async function restoreServer(snapshotFolder,targetFolder,{keepDevices=false,sha256}={}){
  requireValue(typeof keepDevices==='boolean');
  const source=resolve(snapshotFolder),target=resolve(targetFolder);
  const expected=await verifyServer(source,{sha256});
  return produce(source,target,true,async stage=>{
    const path=join(stage,'relay.sqlite');
    await copyFile(join(source,file),path,constants.COPYFILE_EXCL);
    requireValue(await checksum(path)===expected.sha256,'Snapshot changed during restore');
    return clean(path,!keepDevices);
  });
}
