// Local administration only. Use SQLite's online backup API to include
// committed WAL pages. Never touch the live database during restore.
import {DatabaseSync,backup} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createReadStream,constants} from 'node:fs';
import {lstat,readFile,writeFile,mkdir,mkdtemp,readdir,link,copyFile,rm,open} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {frame} from './relay.mjs';

const file='snapshot.sqlite',metadata='manifest.json';
const format='platinum-relay-v1';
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
function inspect(db){
  db.exec('PRAGMA trusted_schema=OFF');
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all();
  requireValue(tables.map(r=>r.name).join(',')==='changes,members,tickets');
  requireValue(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type NOT IN ('table','index')").get());
  requireValue(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
  const count=sql=>db.prepare('SELECT count(*) AS n FROM '+sql).get().n;
  requireValue(count("members WHERE role='owner'")===1,'One registered owner is required');
  const {account}=db.prepare("SELECT account FROM members WHERE role='owner'").get();
  const id=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
  requireValue(id(account)&&!count('tickets'));
  for(const row of db.prepare('SELECT * FROM members').iterate()){
    requireValue(row.account===account&&id(row.id)&&id(row.token)&&row.wrapped===null&&
      ['owner','member'].includes(row.role)&&typeof row.name==='string'&&row.name.length<=48);
  }
  let events=0;
  for(const row of db.prepare('SELECT * FROM changes ORDER BY seq').iterate()){
    frame(row);
    events++;
    requireValue(row.account===account&&id(row.device)&&row.seq===events&&[0,1].includes(row.conflict));
  }
  return {events,devices:count('members')};
}
function clean(path,ownerOnly=false){
  const db=new DatabaseSync(path);
  try{
    db.exec(`PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE;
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
export async function verifyServer(folder){
  await directory(folder);
  const items=(await readdir(folder)).filter(name=>name!=='.DS_Store'&&name!=='desktop.ini');
  requireValue(items.length===2&&items.includes(file)&&items.includes(metadata),'Expected an intact snapshot directory');
  const path=join(folder,file),meta=join(folder,metadata);
  requireValue(await regular(meta)<4096);
  const m=JSON.parse(await readFile(meta,'utf8'));
  requireValue(m.format===format&&m.bytes===await regular(path)&&m.sha256===await checksum(path),'Snapshot checksum mismatch');
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const result=inspect(db);
    requireValue(m.events===result.events&&m.devices===result.devices);
    return {...result,sha256:m.sha256};
  }finally{db.close();}
}
async function produce(target,restore,run){
  // Reserve a fresh directory, or accept an explicitly empty restore target.
  try{await mkdir(target,{mode:0o700});}
  catch(error){
    if(!restore||error.code!=='EEXIST')throw error;
    await directory(target);
    const info=await lstat(target);
    requireValue(process.platform==='win32'||(info.mode&0o077)===0,'Restore target needs private permissions (0700)');
  }
  requireValue((await readdir(target)).length===0,'Destination must be empty');
  const stage=await mkdtemp(join(target,'.preparing-'));
  try{
    const result=await run(stage);
    const items=await readdir(target);
    requireValue(items.length===1&&join(target,items[0])===stage,'Directory changed during preparation');
    const names=restore?['relay.sqlite']:[file,metadata];
    for(const name of names){
      const path=join(stage,name);
      const handle=await open(path,'r+');
      try{
        if(process.platform!=='win32')await handle.chmod(0o600);
        await handle.sync();
      }finally{await handle.close();}
      // An exclusive hard link cannot replace another process's file.
      await link(path,join(target,name));
    }
    return result;
  }finally{await rm(stage,{recursive:true,force:true});}
}
export async function backupServer(sourceFolder,snapshotFolder){
  const source=resolve(sourceFolder),target=resolve(snapshotFolder);
  await directory(source);
  const live=join(source,'relay.sqlite');
  await regular(live);
  return produce(target,false,async stage=>{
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
export async function restoreServer(snapshotFolder,targetFolder,{keepDevices=false}={}){
  requireValue(typeof keepDevices==='boolean');
  const source=resolve(snapshotFolder),target=resolve(targetFolder);
  const expected=await verifyServer(source);
  return produce(target,true,async stage=>{
    const path=join(stage,'relay.sqlite');
    await copyFile(join(source,file),path,constants.COPYFILE_EXCL);
    requireValue(await checksum(path)===expected.sha256,'Snapshot changed during restore');
    return clean(path,!keepDevices);
  });
}
