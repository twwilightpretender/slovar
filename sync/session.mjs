// Device-side only. The relay never receives passwords, account keys, or the
// second half of a QR invitation. A non-local origin must be explicitly configured and is bound to the identity.
import {randomBytes,createCipheriv,createDecipheriv,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync,existsSync,writeFileSync,readFileSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {device,validOrigin} from './device.mjs';
import {groups,group} from './groups.mjs';
import {check,relay} from './relay.mjs';
import {backupServer} from './server-snapshot.mjs';
import {recoverHostSwitch,restoreHostSnapshot} from './host-restore.mjs';
import {httpsAddress} from './pairing.mjs';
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
const allowed={test:name=>!!group(name)};
function preferences(input){
  if(input===null)return null;
  check(input&&typeof input==='object'&&Object.keys(input).every(k=>groups.includes(k)&&typeof input[k]==='boolean'));
  const result=Object.fromEntries(groups.map(k=>[k,input[k]===true]));
  check(Object.values(result).some(Boolean));
  return result;
}
const recoveryLabel='Platinum local unlock key v1';
const vaultLabel='Platinum local identity v1';
function failure(error){
  // Never retry invalid data, stale cursors or an authorization failure.
  const retryable=error.name==='TimeoutError'||/^Sync HTTP (?:408|502|503|504)$/.test(error.message)||
    ['ECONNREFUSED','ECONNRESET','EPIPE','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH',
      'EAI_AGAIN','ENOTFOUND','ENETDOWN','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code);
  return {offline:true,retryable,...(error.message==='Sync HTTP 409'?{historyChanged:true}:{}),revoked:error.message==='Sync HTTP 403'};
}
export function session(dir,port=50431,origin='',ui={}){
  check(Number.isInteger(port)&&port>=1024&&port<=65535);
  mkdirSync(dir,{mode:0o700,recursive:true});
  const local='http://127.0.0.1:'+port;
  let base=origin||local,host,closing;
  const hostDir=join(dir,'host'),dbFile=join(hostDir,'relay.sqlite');
  async function startHost(create,expectedOwner){
    check(!host&&!origin&&base===local);
    await closing;
    if(create)mkdirSync(hostDir,{recursive:true,mode:0o700});
    else check(existsSync(dbFile));
    host=await relay(dbFile,[],{beta:true,port,expectedOwner});
  }
  async function activate(next){
    if(next.custom){
      check(!next.hosted&&(!origin||origin===next.origin)&&validOrigin(next.origin)&&next.origin.startsWith('https://'));
      base=next.origin;
    }
    checkBinding(next);
    if(next.hosted){
      check(!next.custom&&(next.role==='owner'||next.role==='waiting'));
      recoverHostSwitch(dir,next);
      await startHost(false,next);
    }
  }
  check(validOrigin(base)&&(!origin||base.startsWith('https://')));
  function checkBinding(next){
    // Older accounts predate configurable endpoints and are loopback-only.
    check(next.origin?next.origin===base:!origin);
  }
  const file=join(dir,'account.dat');
  let vaultKey,salt,user,store,retryController,recovery,flight,ending;
  const invitations=new Map();
  function writeAccount(raw){
    const tmp=file+'.'+randomToken();
    writeFileSync(tmp,raw,{mode:0o600,flag:'wx',flush:true});
    try{renameSync(tmp,file);}
    catch(error){try{unlinkSync(tmp);}catch{}throw error;}
  }
  function save(next,backup=recovery){
    writeAccount(JSON.stringify({salt,body:seal(vaultKey,next,vaultLabel),backup}));
    user=next;recovery=backup;
  }
  const canRestore=()=>!user&&!origin&&existsSync(file)&&!!ui.chooseSnapshot&&!!ui.confirmRestore;
  async function restoreHost({password,sha256}){
    if(!canRestore())return {error:'owner'};
    await closing;
    let key;
    try{
      const raw=readFileSync(file,'utf8'),encrypted=JSON.parse(raw);
      let owner;
      try{
        key=await derive(password,encrypted.salt);
        owner=open(key,encrypted.body,vaultLabel);
      }catch{return {error:'password'};}
      if(!owner.hosted||owner.custom||owner.role!=='owner'||owner.origin!==local)return {error:'owner'};
      return await restoreHostSnapshot({dir,owner,ui,sha256,commit(id){
        check(!ending&&readFileSync(file,'utf8')===raw);
        // Keep the password and recovery code, but require a new opt-in
        // before any automatic exchange with the replacement server.
        const next={...owner,last:undefined,automatic:null,restoreStage:id};
        const staged=JSON.stringify({...encrypted,body:seal(key,next,vaultLabel)});
        writeAccount(staged);
        return ()=>{if(readFileSync(file,'utf8')===staged)writeAccount(raw);};
      }});
    }catch{return {error:'storage'};}
    finally{key?.fill(0);}
  }
  function close(){
    retryController?.abort();
    base=origin||local;
    if(host){closing=host.close();host=null;}
    store?.close();store=null;user=null;recovery=null;vaultKey?.fill(0);vaultKey=null;invitations.clear();
    return closing;
  }
  function connect(){
    if(user?.key&&!store)store=device(join(dir,'queue.sqlite'),{...user,origin:base,device:user.id,key:Buffer.from(user.key,'hex')});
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
      id:user?.id,code:user?.id.slice(-8),last:user?.last,port,origin:base===local?'':base,
      hosted:!!host,canChooseServer:!!ui.confirmOrigin&&!origin,canBackup:!!host&&!!ui.chooseFolder,
      canRestore:canRestore(),automatic:user?.automatic??null,
      recovery:!!(user?recovery:existsSync(file)&&JSON.parse(readFileSync(file,'utf8')).backup)};
  }
  async function enroll({code,password,name,endpoint},hosted=false){
    check(!user&&!existsSync(file));
    check(typeof password==='string'&&password.length>=12&&password.length<=512&&
      typeof name==='string'&&name.trim()&&name.length<=48&&!/[\x00-\x1f\x7f]/.test(name));
    if(hosted){
      check(!code&&!endpoint&&!origin);
      await startHost(true);
      const owner=host.bootstrap();
      check(owner);
      code='PL5-'+owner.secret;
    }
    const match=/^PL5-([0-9a-f]{64})(?:-([0-9a-f]{64}))?$/.exec(code);
    check(typeof code==='string'&&match&&typeof name==='string'&&name.trim()&&name.length<=48);
    if(endpoint){
      check(!origin&&ui.confirmOrigin&&httpsAddress(endpoint));
      check(await ui.confirmOrigin(endpoint));
      base=endpoint;
    }
    const [,secret,wrap]=match;
    salt=randomToken();vaultKey=await derive(password,salt);
    const id=randomToken(),token=randomToken();
    // Generate the owner key before submitting the ticket. A lost HTTP reply
    // can be recovered using the token saved in the protected local vault.
    const next={id,origin:base,hosted,custom:!!endpoint,name:name.trim(),token,wrap,role:'waiting',initial:wrap?undefined:randomToken()};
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
      id,name,role,code:id.slice(-8),canApprove:role==='pending'&&invitations.has(ticket)&&expires>Date.now(),
      ref:role==='pending'?invitations.get(ticket)?.ref:undefined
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
    if(action==='probe'){
      // An unlinked device can only probe its configured server or the
      // loopback tunnel. Never use an address from the renderer or a QR here.
      check(!existsSync(file)||user);
      try{
        const res=await fetch(base+'/v1/status',{method:'HEAD',credentials:'omit',
          redirect:'error',signal:AbortSignal.timeout(3500)});
        return res.status===204&&res.headers.get('x-platinum-sync')==='1'?'ready':'unknown';
      }catch{return 'offline';}
    }
    if(action==='lock'){await close();return status();}
    if(action==='restoreServer')return restoreHost(data);
    if(action==='enroll'||action==='host'){
      check(!user&&!existsSync(file));
      try{await enroll(data,action==='host');return status();}
      catch(error){
        if(!user)await close();
        throw error;
      }
    }
    if(action==='unlock'){
      check(!user);
      const encrypted=JSON.parse(readFileSync(file,'utf8'));
      const key=await derive(data.password,encrypted.salt);
      try{
        const next=open(key,encrypted.body,vaultLabel);
        await activate(next);
        salt=encrypted.salt;vaultKey=key;recovery=encrypted.backup;
        user=next;connect();return status();
      }catch(error){key.fill(0);close();throw error;}
    }
    if(action==='recover'){
      check(!user&&typeof data.code==='string'&&/^PL9-[a-f0-9]{64}$/.test(data.code));
      const encrypted=JSON.parse(readFileSync(file,'utf8'));
      const key=Buffer.from(open(Buffer.from(data.code.slice(4),'hex'),encrypted.backup,recoveryLabel),'hex');
      try{
        const next=open(key,encrypted.body,vaultLabel);
        await activate(next);
        salt=randomToken();vaultKey=await derive(data.password,salt);
        // Replace the password and invalidate the code in one atomic rename.
        // Never start sending a recovered profile without renewed consent.
        save({...next,automatic:null},null);
        connect();return status();
      }catch(error){close();throw error;}
      finally{key.fill(0);}
    }
    check(user);
    if(action==='check'&&!store){
      const identity=await send('identity');
      if(identity.role!=='pending'||user.role!=='pending')await finish(identity);
      else check(identity.account===user.account);
      return status();
    }
    if(action==='cancel'&&!store){
      if(user.hosted){
        // A lost owner enrolment reply can leave an owner in the local
        // database. Keep the matching database and vault together.
        await close();
        renameSync(dir,dir+'.cancelled-'+randomToken());
        mkdirSync(dir,{mode:0o700});
      }else{
        renameSync(file,file+'.pending-'+randomToken());await close();
      }
      return status();
    }
    check(store);
    if(action==='backupServer'){
      check(host&&user.hosted&&user.role==='owner'&&ui.chooseFolder);
      const parent=await ui.chooseFolder();
      if(!parent)return null;
      const folder='Platinum-Sync-'+new Date().toISOString().replaceAll(':','-');
      const {events,devices,sha256}=await backupServer(hostDir,join(parent,folder));
      return {events,devices,folder,sha256};
    }
    if(action==='archive'){
      // An old journal belongs to its original account. Re-enrolment always
      // starts a clean queue, while the encrypted old one stays recoverable.
      check(data.id===user.id&&!user.automatic&&data.confirm===true);
      const count=store.queued();
      check(data.pending===count&&(!count||data.keepOffline===true));
      const confirmation=await derive(data.password,salt);
      try{check(open(confirmation,JSON.parse(readFileSync(file,'utf8')).body,vaultLabel).id===user.id);}
      finally{confirmation.fill(0);}
      const suffix='.archived-'+Date.now()+'-'+randomToken().slice(0,8);
      await close();
      renameSync(dir,dir+suffix);
      mkdirSync(dir,{mode:0o700});
      return {folder:'Sync'+suffix};
    }
    if(action==='recoveryCode'){
      const confirmation=await derive(data.password,salt);
      try{open(confirmation,JSON.parse(readFileSync(file,'utf8')).body,vaultLabel);}
      finally{confirmation.fill(0);}
      const secret=randomToken();
      save(user,seal(Buffer.from(secret,'hex'),vaultKey.toString('hex'),recoveryLabel));
      return 'PL9-'+secret;
    }
    if(action==='setAutomatic'){
      const automatic=preferences(data.selected);
      if(automatic)check(store.canSend(automatic));
      save({...user,automatic});
      return status();
    }
    if(action==='invite'){
      for(const [id,item] of invitations)if(item.expires<Date.now())invitations.delete(id);
      const {secret,expires}=await send('invite'),wrap=randomToken();
      check(/^[0-9a-f]{64}$/.test(secret)&&Number.isSafeInteger(expires));
      const ref=randomToken();
      invitations.set(digest(secret),{wrap,expires,ref});
      return {code:'PL5-'+secret+'-'+wrap,expires,ref};
    }
    if(action==='withdraw'){
      const ticket=[...invitations].find(([,item])=>item.ref===data.ref)?.[0];
      check(user.role==='owner'&&ticket);
      // Even if an older server doesn't support withdrawal, stop this
      // client from ever releasing the account key for that invitation.
      invitations.delete(ticket);
      try{return (await send('withdraw',{ticket})).ok===true;}
      catch{return false;}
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
    if(action==='queuedGroups')return store.queuedGroups();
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
        const issue=failure(error);
        if((issue.revoked||issue.historyChanged)&&user.automatic)save({...user,automatic:null});
        return {...issue,pending:store.queued()};
      }finally{retryController=null;}
      save({...user,last:Date.now()});
      return summary();
    }
    const automatic=action==='automatic';
    const selected=automatic?user.automatic:data.selected?preferences(data.selected):null;
    if(selected&&!automatic&&(action==='exchange'||action==='resolve')&&!store.canSend(selected))
      return {blocked:true};
    if(action==='exchange'||automatic){
      validate(data.entries);
      check(!selected||data.entries.every(([name])=>selected[group(name)]));
      if(automatic){
        check(selected&&JSON.stringify(selected)===JSON.stringify(preferences(data.selected)));
        if(!store.canSend(selected))return {blocked:true};
      }
      store.capture(data.entries);
    }else if(action==='resolve'){
      const state=store.state();
      const chosen=state.conflicts.find(c=>c.op===data.op);
      check(chosen&&(!selected||selected[group(chosen.name)])&&data.cursor===state.cursor&&typeof data.alternate==='boolean');
      store.resolve(data.op,data.alternate);
    }else throw Error('Unsupported request');
    const controller=retryController=new AbortController();
    try{
      await store.exchange(base,{signal:controller.signal});
      if(store.reconcile(selected))await store.exchange(base,{signal:controller.signal});
    }catch(e){
      if(controller.signal.aborted)return {stopped:true};
      const issue=failure(e);
      if((issue.revoked||issue.historyChanged)&&user.automatic)save({...user,automatic:null});
      return {...result(),...issue};
    }finally{retryController=null;}
    save({...user,last:Date.now()});
    const snapshot=result();
    if(selected){
      snapshot.records=snapshot.records.filter(([name])=>selected[group(name)]);
      snapshot.conflicts=snapshot.conflicts.filter(c=>selected[group(c.name)]);
    }
    if(automatic){
      // A locally removed card or note is never silently resurrected.
      const current=new Set(data.entries.map(([k])=>k));
      snapshot.suppressed=[];
      snapshot.records=snapshot.records.filter(([name])=>{
        if(current.has(name)||!store.previouslySeen(name))return true;
        snapshot.suppressed.push(name);return false;
      });
    }
    return snapshot;
  }
  function shutdown(){
    if(ending)return ending;
    if(!flight)return close();
    retryController?.abort();
    // Closing a Mac window can leave the process alive. An in-flight
    // unlock must not restart the server after the window disappears.
    ending=flight.then(close,close).finally(()=>{ending=null;});
    return ending;
  }
  return {close:shutdown,async call(action,data={}){
    if(action==='stopRetry'){retryController?.abort();return;}
    if(flight||ending)throw Error('Busy');
    flight=run(action,data);
    try{return await flight;}finally{flight=null;}
  }};
}
