// Separate from Electron. Loopback or an explicitly configured HTTPS origin. Record identity
// and content are encrypted locally, including offline operations.
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHmac,createCipheriv,createDecipheriv,hkdfSync} from 'node:crypto';
import {group,mergeShared} from './groups.mjs';
import {frame,check,atomic} from './relay.mjs';

export function validOrigin(url){
  if(typeof url!=='string')return false;
  try{
    const origin=new URL(url);
    return origin.origin===url&&(origin.protocol==='https:'||
      (origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&Number(origin.port)>=1024));
  }catch{return false;}
}
export const random=()=>randomBytes(32).toString('hex');
function recordCodec({account,device,key}){
  check(Buffer.isBuffer(key)&&key.length===32);
  const enc=hkdfSync('sha256',key,account,'Platinum record v1',32);
  const tag=hkdfSync('sha256',key,account,'Platinum object v1',32);
  const objectId=name=>createHmac('sha256',tag).update(name).digest('hex');
  const aad=({object,op,parent})=>Buffer.from(JSON.stringify(['Platinum lab v1',account,object,op,parent]));
  const identity=objectId('device/'+device);
  function unpack(item){
    const row=frame(item),bytes=Buffer.from(row.payload,'base64');
    const decipher=createDecipheriv('aes-256-gcm',enc,bytes.subarray(0,12));
    decipher.setAAD(aad(row));decipher.setAuthTag(bytes.subarray(-16));
    const data=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]).toString());
    check(typeof data.name==='string'&&data.name.length<1024&&objectId(data.name)===row.object&&Object.hasOwn(data,'value'));
    // Prior clients included a local book name with each note. Strip that
    // field before comparing either a downloaded or a persisted revision.
    if(data.name.startsWith('note/')&&data.value?.data)delete data.value.data.title;
    return {...data,op:row.op,conflict:!!item.conflict};
  }
  return {identity,unpack,objectId,aad,enc};
}
// Restore can authenticate a snapshot with the normal reader without
// opening, initializing or updating the local journal.
export function eventReader(options){
  const {identity,unpack}=recordCodec(options);
  return {identity,unpack};
}
export function device(file,{account,device,token,key,origin}){
  const {identity,unpack,objectId,aad,enc}=recordCodec({account,device,key});
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS state(identity TEXT, cursor INTEGER);
   CREATE TABLE IF NOT EXISTS localbase(object TEXT PRIMARY KEY,stamp TEXT,op TEXT);
   CREATE TABLE IF NOT EXISTS events(ord INTEGER PRIMARY KEY,op TEXT UNIQUE,object TEXT,parent TEXT,
     payload TEXT,seq INTEGER UNIQUE,conflict INTEGER);
   CREATE INDEX IF NOT EXISTS byObject ON events(object,ord);`);
  const old=db.prepare('SELECT identity FROM state').get();
  if(!old)db.prepare('INSERT INTO state VALUES(?,0)').run(identity);
  else if(old.identity!==identity){db.close();throw Error('Wrong device or key');}
  const head=db.prepare(`SELECT * FROM events WHERE object=? AND (conflict=0 OR seq IS NULL)
    ORDER BY (seq IS NULL) DESC,seq DESC,ord DESC LIMIT 1`);
  // Read the latest nonconflicting version and outstanding alternatives only.
  // Obsolete book positions can number in the thousands on an active device.
  const all=db.prepare(`SELECT * FROM events WHERE conflict=1 OR
    seq IN (SELECT MAX(seq) FROM events WHERE conflict=0 GROUP BY object) ORDER BY seq`);
  const pending=db.prepare('SELECT op,object,parent,payload FROM events WHERE seq IS NULL ORDER BY ord LIMIT 8');
  const seen=db.prepare('SELECT * FROM events WHERE op=?');
  const insert=db.prepare('INSERT INTO events(op,object,parent,payload,seq,conflict) VALUES(?,?,?,?,?,?)');
  const position=db.prepare('SELECT cursor FROM state');
  const recent=db.prepare('SELECT * FROM events WHERE seq IS NOT NULL ORDER BY seq DESC LIMIT 2');
  function queue(name,value,{restore=false,expected}={}){
    check(typeof name==='string'&&name.length>0&&name.length<1024&&value!==undefined);
    const object=objectId(name),last=head.get(object);
    if(last){
      const current=unpack(last);
      if(JSON.stringify(current.value)===JSON.stringify(value))return current.op;
      if(current.value===null&&!restore)throw Error('Deleted record requires explicit restoration');
    }
    const row={op:random(),parent:expected===undefined?(last?.op??null):expected,object};
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',enc,nonce);
    cipher.setAAD(aad(row));
    row.payload=Buffer.concat([nonce,cipher.update(JSON.stringify({name,value})),cipher.final(),cipher.getAuthTag()]).toString('base64');
    frame(row);
    insert.run(row.op,object,row.parent,row.payload,null,null);
    return row.op;
  }
  // The local baseline advances only for a queued local edit or an explicitly
  // applied preview. Merely downloading a page must not turn a stale copy
  // into a newer change on the next retry.
  const baseline=db.prepare('SELECT stamp,op FROM localbase WHERE object=?');
  const saveBase=db.prepare('INSERT OR REPLACE INTO localbase VALUES(?,?,?)');
  function capture(entries,applied=false){
    return atomic(db,()=>{
      for(const [name,value] of entries){
        const object=objectId(name),stamp=objectId('value/'+JSON.stringify(value));
        const old=baseline.get(object);
        const latest=head.get(object);
        // Selecting an alternate that is already on this device can leave
        // no local diff to apply. Rebase only a byte-identical baseline.
        let expected=old?.op??null;
        if(old&&latest&&expected!==latest.op&&
           objectId('value/'+JSON.stringify(unpack(latest).value))===old.stamp)expected=latest.op;
        if(!applied&&old&&old.stamp!==stamp&&name.startsWith('note/')){
          // An upgrade must not turn a title-only migration into an edit.
          const previous=seen.get(old.op);
          if(previous&&JSON.stringify(unpack(previous).value)===JSON.stringify(value)){
            saveBase.run(object,stamp,expected);
            continue;
          }
        }
        if(!applied&&old?.stamp===stamp){
          if(expected!==old.op)saveBase.run(object,stamp,expected);
          continue;
        }
        // Known words are additive. Preserve the union in the outbox even
        // if the application is closed directly after applying a preview.
        // Projection must not acknowledge an unrelated value. An old UI can
        // change positions during capture, before the next apply.
        if(applied&&latest&&!name.startsWith('known/')&&
           JSON.stringify(unpack(latest).value)!==JSON.stringify(value))continue;
        const op=applied?(latest&&name.startsWith('known/')?queue(name,value):latest?.op)
                        :queue(name,value,{expected});
        if(op)saveBase.run(object,stamp,op);
      }
    });
  }
  function apply(rows){
    atomic(db,()=>{
      let cursor=position.get().cursor;
      for(const row of rows){
        check(Number.isSafeInteger(row.seq)&&row.seq>cursor&&(row.conflict===0||row.conflict===1));
        unpack(row);
        const local=seen.get(row.op);
        if(local){
          check(local.seq===null&&local.payload===row.payload&&local.object===row.object&&local.parent===row.parent);
          db.prepare('UPDATE events SET seq=?,conflict=? WHERE op=?').run(row.seq,row.conflict,row.op);
        }else insert.run(row.op,row.object,row.parent,row.payload,row.seq,row.conflict);
        cursor=row.seq;
      }
      db.prepare('UPDATE state SET cursor=?').run(cursor);
    });
  }
  const pendingRows=db.prepare('SELECT * FROM events WHERE seq IS NULL');
  function queuedGroups(){
    const categories=new Set();
    for(const row of pendingRows.iterate()){
      let {name}=unpack(row);
      if(name.startsWith('resolved/')){
        const conflict=seen.get(name.slice(9));
        check(conflict);
        name=unpack(conflict).name;
      }
      const category=group(name);
      check(category);
      categories.add(category);
    }
    return [...categories];
  }
  const canSend=selected=>queuedGroups().every(category=>selected[category]);
  let busy=false;
  async function exchange(url,{transport=fetch,signal}={}){
    // Never follow a redirect with credentials, nor accept cleartext remote origins.
    check(validOrigin(url)&&(origin?url===origin:url.startsWith('http://127.0.0.1:')));
    if(busy)throw Error('Sync already running');
    busy=true;
    let anchor;
    async function send(route,body){
      signal?.throwIfAborted();
      const deadline=AbortSignal.timeout(6000);
      const response=await transport(url+'/v1/'+route,{method:'POST',redirect:'error',credentials:'omit',
        headers:{'content-type':'application/json',authorization:'Bearer '+token,
          ...(anchor?{'x-platinum-checkpoint':anchor}:{})},
        body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,deadline]):deadline});
      if(!response.ok)throw Error('Sync HTTP '+response.status);
      const data=await response.json();
      check(Array.isArray(data)&&data.length<=8);
      return data;
    }
    try{
      // A server restored from an old snapshot can re-use sequence numbers.
      // Compare a receipt before sending *any* local edits, even to old relays.
      // The previous account-specific sequence need not be cursor - 1.
      const [last,previous]=recent.all();
      if(last){
        if(last.seq!==position.get().cursor)throw Error('Sync HTTP 409');
        anchor=last.seq+'-'+last.op;
        const [remote]=await send('pull',{after:previous?.seq??0});
        if(!remote||['seq','op','object','parent','payload','conflict'].some(k=>remote[k]!==last[k]))
          throw Error('Sync HTTP 409');
      }
      // Only a durably committed incoming page acknowledges the outbox.
      // Loss of the reply leaves the original ciphertext queued for retry.
      for(;;){
        const batch=pending.all();
        if(batch.length)await send('push',batch);
        for(;;){
          const rows=await send('pull',{after:position.get().cursor});
          if(!rows.length)break;
          apply(rows);
          const receipt=rows.at(-1);
          anchor=receipt.seq+'-'+receipt.op;
          if(rows.length<8)break;
        }
        if(batch.length&&seen.get(batch[0].op).seq===null)throw Error('Missing receipt');
        if(!pending.get())break;
      }
      return position.get().cursor;
    }finally{busy=false;}
  }
  const pendingCount=db.prepare('SELECT COUNT(*) AS n FROM events WHERE seq IS NULL');
  const queued=()=>pendingCount.get().n;
  function state(){
    const records=new Map(),alternate=new Map();
    for(const row of all.iterate()){
      const data=unpack(row);
      if(row.conflict)alternate.set(row.op,data);
      else{
        records.set(data.name,data.value);
        if(data.name.startsWith('resolved/')&&data.value===true)alternate.delete(data.name.slice(9));
      }
    }
    return {records,conflicts:[...alternate.values()],pending:queued(),cursor:position.get().cursor};
  }
  return {
    exchange,state,queue,capture,queued,canSend,queuedGroups,
    previouslySeen(name){return !!baseline.get(objectId(name));},
    queueAll(entries){return atomic(db,()=>Array.from(entries,([k,v])=>queue(k,v)));},
    resolve(op,alternate){
      const choice=state().conflicts.find(c=>c.op===op);
      check(choice&&typeof alternate==='boolean');
      atomic(db,()=>{
        if(alternate)queue(choice.name,choice.value);
        queue('resolved/'+op,true);
      });
    },
    reconcile(selected){
      const {records,conflicts}=state();
      return atomic(db,()=>{
        let changed=false;
        for(const {name,value,op} of conflicts){
          if(selected&&!selected[group(name)])continue;
          const primary=records.get(name);
          const merged=mergeShared(name,primary,value);
          if(merged!==undefined){
            queue(name,merged);records.set(name,merged);
          }else if(name.startsWith('known/')&&Array.isArray(value)&&Array.isArray(primary)){
            const union=[...new Set([...primary,...value])].sort();
            queue(name,union);records.set(name,union);
          }else if(name.startsWith('position/')){
            // Simply opening the same edition can advance the timestamp.
            const compare=v=>JSON.stringify({...v,shelf:v?.shelf?{...v.shelf,updated:0}:null});
            if(compare(primary)!==compare(value))continue;
          }else if(JSON.stringify(primary)!==JSON.stringify(value))continue;
          queue('resolved/'+op,true);changed=true;
        }
        return changed;
      });
    },
    // Explicitly acknowledge an alternate only after a user has seen it.
    dismiss(op){
      if(!state().conflicts.some(c=>c.op===op))throw Error('No such conflict');
      return queue('resolved/'+op,true);
    },
    close(){db.close();}
  };
}
