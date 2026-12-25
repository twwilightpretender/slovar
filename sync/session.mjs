// Device-side only. The relay never receives passwords, account keys, or the
// second half of a QR invitation. The beta endpoint is always a loopback port.
import {randomBytes,createCipheriv,createDecipheriv,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync,existsSync,writeFileSync,readFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {device} from './device.mjs';
import {check} from './relay.mjs';
import {digest,randomToken} from './members.mjs';

function seal(key,value,aad){
  const nonce=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',key,nonce);
  c.setAAD(Buffer.from(aad));
  return Buffer.concat([nonce,c.update(JSON.stringify(value)),c.final(),c.getAuthTag()]).toString('base64');
}
function open(key,bytes,aad){
  const data=Buffer.from(bytes,'base64');
  const c=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  c.setAAD(Buffer.from(aad));c.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([c.update(data.subarray(12,-16)),c.final()]).toString());
}
async function derive(password,salt){
  check(typeof password==='string'&&password.length>=12&&password.length<=512);
  return promisify(scrypt)(password,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024});
}
const allowed=/^(?:(?:note|bookmark|card|position|known)\/[a-z0-9:-]{1,128}|resume)$/i;
function failure(error){
  // Never retry invalid data, stale cursors or an authorization failure.
  const retryable=error.name==='TimeoutError'||/^Sync HTTP (?:408|502|503|504)$/.test(error.message)||
    ['ECONNREFUSED','ECONNRESET','EPIPE','ETIMEDOUT','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code);
  return {offline:true,retryable,revoked:error.message==='Sync HTTP 403'};
}
export function session(dir,port=50431){
  check(Number.isInteger(port)&&port>=1024&&port<=65535);
  mkdirSync(dir,{mode:0o700,recursive:true});
  const base='http://127.0.0.1:'+port;
  const file=join(dir,'account.dat');
  let vaultKey,salt,user,store,retryController,busy=false;
  const invitations=new Map();
  function save(next){
    const tmp=file+'.'+randomToken();
    writeFileSync(tmp,JSON.stringify({salt,body:seal(vaultKey,next,'Platinum local identity v1')}),{mode:0o600,flag:'wx',flush:true});
    renameSync(tmp,file);
    user=next;
  }
  function close(){
    retryController?.abort();
    store?.close();store=null;user=null;vaultKey?.fill(0);vaultKey=null;invitations.clear();
  }
  function connect(){
    if(user?.key&&!store)store=device(join(dir,'queue.sqlite'),{...user,device:user.id,key:Buffer.from(user.key,'hex')});
  }
  async function send(route,body={},token=user.token){
    const res=await fetch(base+'/v1/'+route,{method:'POST',redirect:'error',credentials:'omit',
      headers:{'content-type':'application/json',authorization:'Bearer '+token},
      body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error('Sync HTTP '+res.status);
    return res.json();
  }
  function status(){
    return {linked:existsSync(file),unlocked:!!user,ready:!!store,role:user?.role,name:user?.name,
      id:user?.id,code:user?.id.slice(-8),last:user?.last,port};
  }
  async function enroll({code,password,name}){
    check(!user&&!existsSync(file));
    const match=/^PL5-([0-9a-f]{64})(?:-([0-9a-f]{64}))?$/.exec(code);
    check(match&&typeof name==='string'&&name.trim()&&name.length<=48);
    const [,secret,wrap]=match;
    salt=randomToken();vaultKey=await derive(password,salt);
    const id=randomToken(),token=randomToken();
    // Generate the owner key before submitting the ticket. A lost HTTP reply
    // can be recovered using the token saved in the protected local vault.
    const next={id,name:name.trim(),token,wrap,role:'waiting',initial:wrap?undefined:randomToken()};
    save(next);
    let response;
    try{response=await send('link',{id,tokenHash:digest(token),name:next.name},secret);}
    catch(e){
      if(e.message==='Sync HTTP 400'||e.cause?.code==='ECONNREFUSED'){
        renameSync(file,file+'.unused-'+randomToken());close();
      }
      throw e;
    }
    await finish(response);
  }
  async function finish({role,account,wrapped}){
    check(/^[0-9a-f]{64}$/.test(account)&&(!user.account||account===user.account));
    if(role==='owner'){
      check(user.initial&&!user.wrap);
      save({...user,account,role,key:user.initial,initial:undefined});
    }else if(role==='member'){
      check(user.wrap&&wrapped);
      const key=open(Buffer.from(user.wrap,'hex'),wrapped,account+user.id);
      check(typeof key==='string'&&/^[0-9a-f]{64}$/.test(key));
      save({...user,account,role,key,wrap:undefined});
      await send('received').catch(()=>{});
    }else{
      check(role==='pending'&&user.wrap);save({...user,account,role});
    }
    connect();
  }
  async function list(){
    return (await send('devices')).map(({id,name,role,ticket,expires})=>({
      id,name,role,code:id.slice(-8),canApprove:invitations.has(ticket)&&expires>Date.now()
    }));
  }
  function validate(entries){
    check(Array.isArray(entries)&&entries.length<=40000);
    for(const entry of entries)check(Array.isArray(entry)&&entry.length===2&&typeof entry[0]==='string'&&allowed.test(entry[0])&&entry[1]!==null);
  }
  function result(){
    const {pending,records,conflicts,cursor}=store.state();
    return {pending,cursor,records:[...records].filter(([k])=>allowed.test(k)),conflicts,last:user.last};
  }
  function summary(){
    const {pending,conflicts}=store.state();
    return {pending,conflicts:conflicts.length};
  }
  async function run(action,data){
    if(action==='status')return status();
    if(action==='lock'){close();return status();}
    if(action==='enroll'){await enroll(data);return status();}
    if(action==='unlock'){
      check(!user);
      const encrypted=JSON.parse(readFileSync(file,'utf8'));
      salt=encrypted.salt;vaultKey=await derive(data.password,salt);
      user=open(vaultKey,encrypted.body,'Platinum local identity v1');connect();
      return status();
    }
    check(user);
    if(action==='check'&&!store){await finish(await send('identity'));return status();}
    if(action==='cancel'&&!store){
      renameSync(file,file+'.pending-'+randomToken());close();return status();
    }
    check(store);
    if(action==='invite'){
      for(const [id,item] of invitations)if(item.expires<Date.now())invitations.delete(id);
      const {secret,expires}=await send('invite'),wrap=randomToken();
      invitations.set(digest(secret),{wrap,expires});
      return {code:'PL5-'+secret+'-'+wrap,expires};
    }
    if(action==='devices')return list();
    if(action==='revoke'){await send('revoke',{id:data.id});return list();}
    if(action==='approve'){
      const member=(await send('devices')).find(m=>m.id===data.id&&m.role==='pending');
      check(member&&member.id.slice(-8)===data.code);
      const pass=invitations.get(member.ticket);
      check(pass&&pass.expires>Date.now());
      const wrapped=seal(Buffer.from(pass.wrap,'hex'),user.key,user.account+member.id);
      await send('approve',{id:member.id,ticket:member.ticket,wrapped});
      invitations.delete(member.ticket);return list();
    }
    if(action==='applied'){
      validate(data.entries);
      check(data.cursor===store.state().cursor);
      store.capture(data.entries,true);return status();
    }
    if(action==='snapshot')return result();
    if(action==='summary')return summary();
    if(action==='previewConflicts'){
      const {records,conflicts}=store.state();
      return conflicts.filter(c=>allowed.test(c.name)).slice(0,100)
        .map(({name,value})=>({name,first:records.get(name),second:value}));
    }
    if(action==='retry'){
      // A retry can only replay ciphertext already committed by a manual
      // exchange. No new profile read, decision, reconciliation or import.
      check(Object.keys(data).length===0&&store.queued()>0);
      const controller=retryController=new AbortController();
      try{
        await store.exchange(base,{signal:controller.signal});
      }catch(error){
        if(controller.signal.aborted)return {stopped:true};
        return {...failure(error),pending:store.queued()};
      }finally{retryController=null;}
      save({...user,last:Date.now()});
      return summary();
    }
    if(action==='exchange'){
      validate(data.entries);
      store.capture(data.entries);
    }else if(action==='resolve'){
      const state=store.state();
      const chosen=state.conflicts.find(c=>c.op===data.op);
      check(chosen&&data.cursor===state.cursor&&typeof data.alternate==='boolean');
      store.resolve(data.op,data.alternate);
    }else throw Error('Unsupported request');
    try{
      await store.exchange(base);
      if(store.reconcile())await store.exchange(base);
    }
    catch(e){return {...result(),...failure(e)};}
    save({...user,last:Date.now()});
    return result();
  }
  return {close,async call(action,data={}){
    if(action==='stopRetry'){retryController?.abort();return;}
    if(busy)throw Error('Busy');
    busy=true;
    try{return await run(action,data);}finally{busy=false;}
  }};
}
