// Device-side only. The relay has no access to the owner's local history or
// keys. Read the journal without initializing it or merging anything into it.
import {DatabaseSync} from 'node:sqlite';
import {lstatSync,renameSync,rmdirSync,unlinkSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest,randomToken} from './members.mjs';
import {eventReader} from './device.mjs';
import {restoreServer,verifyServer} from './server-snapshot.mjs';

function requireValue(value,issue='storage'){
  if(!value)throw Object.assign(Error('Restore refused'),{issue});
}
const info=path=>lstatSync(path,{throwIfNoEntry:false});
function directory(path){
  const entry=info(path);
  if(!entry)return false;
  requireValue(entry.isDirectory());
  return true;
}
function regular(path){
  const entry=info(path);
  if(!entry)return false;
  requireValue(entry.isFile()&&entry.nlink===1);
  return true;
}
const journals=['-wal','-shm','-journal'];
function database(path,read){
  // Even a read-only SQLite connection normally creates WAL sidecars.
  // Only for a closed, checkpointed file use the immutable reader. If a
  // crash left a WAL, read it normally so no committed receipts are missed.
  const clean=!journals.map(suffix=>regular(path+suffix)).some(Boolean);
  const location=clean?pathToFileURL(path).href+'?immutable=1':path;
  const db=new DatabaseSync(location,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF; BEGIN');
    const result=read(db);
    if(clean)requireValue(!journals.some(suffix=>info(path+suffix)));
    return result;
  }finally{db.close();}
}
function matchesOwner(db,owner){
  const rows=db.prepare("SELECT id,account,token FROM members WHERE role='owner' LIMIT 2").all();
  if(!rows.length)return false;
  const [row]=rows;
  requireValue(rows.length===1&&row.id===owner.id&&row.account===owner.account&&
    row.token===digest(owner.token),'owner');
  return true;
}
const fields=['op','object','parent','payload'];
function sameReceipt(row,copy){
  requireValue(copy&&copy.conflict===row.conflict&&fields.every(k=>copy[k]===row[k]),'stale');
}
function checkQueue(dir,owner,reader,candidate,receipt){
  const path=join(dir,'queue.sqlite');
  try{
    if(!regular(path)){
      requireValue(!journals.some(suffix=>info(path+suffix)),'queue');
      return;
    }
    database(path,db=>{
      const state=db.prepare('SELECT identity,cursor FROM state LIMIT 2').all();
      requireValue(state.length===1&&state[0].identity===reader.identity,'queue');
      const {cursor}=state[0];
      requireValue(Number.isSafeInteger(cursor)&&cursor>=0,'queue');
      if(cursor)requireValue(receipt.get(cursor),'stale');
      let last=0;
      for(const row of db.prepare('SELECT * FROM events WHERE seq IS NOT NULL ORDER BY seq').iterate()){
        sameReceipt(row,receipt.get(row.seq));
        requireValue(row.seq===++last,'queue');
      }
      requireValue(last===cursor,'queue');
      // A lost HTTP reply can leave an acknowledged event in the outbox.
      // It must be possible to retry that exact operation with this owner.
      const byOp=candidate.prepare('SELECT * FROM changes WHERE account=? AND op=?');
      for(const row of db.prepare('SELECT * FROM events WHERE seq IS NULL').iterate()){
        reader.unpack(row);
        const copy=byOp.get(owner.account,row.op);
        if(copy)requireValue(copy.device===owner.id&&fields.every(k=>copy[k]===row[k]),'stale');
      }
    });
  }catch(error){
    if(error.issue==='stale')throw error;
    requireValue(false,'queue');
  }
}
function checkHost(dir,owner,receipt){
  const host=join(dir,'host'),path=join(host,'relay.sqlite');
  if(!directory(host)||!regular(path))return 'missing';
  try{
    return database(path,db=>{
      const table=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
      const known=table.get('members')&&matchesOwner(db,owner);
      if(!table.get('changes'))return 'damaged';
      // The relay can be ahead of this device if another device pushed
      // changes since the last local exchange. Compare the entire prefix.
      for(const row of db.prepare('SELECT * FROM changes ORDER BY seq').iterate()){
        const copy=receipt.get(row.seq);
        sameReceipt(row,copy);
        requireValue(row.account===copy.account&&row.device===copy.device,'stale');
      }
      return known&&table.get('tickets')&&db.prepare('PRAGMA quick_check').get().quick_check==='ok'
        ?'healthy':'damaged';
    });
  }catch(error){
    // Refuse busy/permission/I/O failures. Only actual SQLite corruption
    // permits falling back to the local journal as the history witness.
    if(error.errcode===11||error.errcode===26)return 'damaged';
    throw error;
  }
}
function compare(dir,owner,reader,path){
  requireValue(directory(dir)&&regular(join(dir,'account.dat'))&&regular(path));
  return database(path,db=>{
    requireValue(matchesOwner(db,owner),'owner');
    try{
      for(const row of db.prepare('SELECT * FROM changes ORDER BY seq').iterate())reader.unpack(row);
    }catch{requireValue(false,'invalid');}
    const receipt=db.prepare('SELECT * FROM changes WHERE seq=?');
    checkQueue(dir,owner,reader,db,receipt);
    return checkHost(dir,owner,receipt);
  });
}
function folders(dir,id){
  requireValue(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id));
  const archive='host-archive-'+id;
  return {host:join(dir,'host'),stage:join(dir,'host-stage-'+id),old:join(dir,archive),archive};
}
// The encrypted account is the intent record. A crash between renames is
// the only point at which both directories exist and the active one does
// not. Never revive an old archive just because a later database was lost.
export function recoverHostSwitch(dir,owner){
  requireValue(directory(dir));
  const id=owner.restoreStage;
  if(id===undefined)return;
  const {host,stage,old}=folders(dir,id);
  if(!directory(host)&&directory(stage)&&directory(old))renameSync(old,host);
  delete owner.restoreStage;
}
export async function restoreHostSnapshot({dir,owner,sha256,ui,commit}){
  let issue='storage';
  try{
    recoverHostSwitch(dir,owner);
    const folder=await ui.chooseSnapshot();
    if(!folder)return null;
    requireValue(typeof folder==='string'&&isAbsolute(folder),'invalid');
    issue='invalid';
    const expected=await verifyServer(folder,{sha256});
    const reader=eventReader({account:owner.account,device:owner.id,key:Buffer.from(owner.key,'hex')});
    issue='storage';
    const previous=compare(dir,owner,reader,join(folder,'snapshot.sqlite'));
    if(await ui.confirmRestore({...expected,previous})!==true)return null;
    const id=randomToken(),{host,old,stage,archive}=folders(dir,id);
    requireValue(!info(stage)&&!info(old));
    // Re-verify against exactly what the owner saw, including when a
    // separate checksum wasn't supplied. Never import devices or invites.
    issue='invalid';
    const restored=await restoreServer(folder,stage,{sha256:expected.sha256});
    issue='storage';
    let preserveStage=false,rollback;
    try{
      requireValue(restored.devices===1&&restored.events===expected.events,'invalid');
      // Dialogs and file copies are asynchronous. Recheck both histories
      // and the account before the synchronous directory switch.
      requireValue(compare(dir,owner,reader,join(stage,'relay.sqlite'))===previous);
      const hadHost=directory(host);
      requireValue(!info(old));
      rollback=commit(id);
      if(hadHost)renameSync(host,old);
      try{
        requireValue(!info(host));
        renameSync(stage,host);
      }catch(error){
        if(hadHost){
          preserveStage=true;
          if(!info(host)){renameSync(old,host);preserveStage=false;}
        }
        throw error;
      }
      return {...restored,sha256:expected.sha256,previous,archive:hadHost?archive:null};
    }catch(error){
      if(!preserveStage){
        // Remove only our unpublished file, never another writer's data.
        try{if(directory(stage)){unlinkSync(join(stage,'relay.sqlite'));rmdirSync(stage);}}catch{}
        rollback?.();
      }
      throw error;
    }
  }catch(error){
    return {error:error.issue??(error.code&&error.code!=='ERR_SQLITE_ERROR'?'storage':issue)};
  }
}
