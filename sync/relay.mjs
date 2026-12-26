// Dev fixtures and opt-in private beta. Never bind a public network interface.
import {members} from './members.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {once} from 'node:events';

const id=/^[a-f0-9]{64}$/;
export function check(value){if(!value)throw Error('Invalid sync record');}
export function atomic(db,fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
}
export function frame(item){
  const {op,object,parent,payload}=item;
  check(typeof op==='string'&&id.test(op)&&typeof object==='string'&&id.test(object));
  check(parent===null||typeof parent==='string'&&id.test(parent));
  check(typeof payload==='string'&&payload.length>=40&&payload.length<=256*1024&&/^[A-Za-z0-9+/]+=*$/.test(payload));
  return {op,object,parent,payload};
}
const digest=v=>createHash('sha256').update(v).digest('hex');
export async function relay(file,devices=[],{beta=false,port=0,now,expectedOwner}={}){
  const db=new DatabaseSync(file);
  if(expectedOwner){
    // Refuse the wrong snapshot before binding any port or updating it.
    try{
      db.exec('PRAGMA trusted_schema=OFF');
      const owner=db.prepare("SELECT id,account,token FROM members WHERE role='owner'").get();
      check(beta&&owner&&owner.id===expectedOwner.id&&owner.token===digest(expectedOwner.token)&&
        (owner.account===expectedOwner.account||!expectedOwner.account&&expectedOwner.role==='waiting'));
    }catch(error){db.close();throw error;}
  }
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS changes(
      seq INTEGER PRIMARY KEY,account TEXT,device TEXT,op TEXT,object TEXT,parent TEXT,
      payload TEXT,conflict INTEGER, UNIQUE(account,op));
    CREATE INDEX IF NOT EXISTS byAccount ON changes(account,seq);
    CREATE INDEX IF NOT EXISTS byObject ON changes(account,object,conflict,seq);`);
  const registry=new Map(devices.map(({account,device,token})=>[digest(token),{account,device}]));
  const directory=beta?members(db,now):null;
  const receipt=db.prepare('SELECT * FROM changes WHERE account=? AND op=?');
  const confirmed=db.prepare('SELECT 1 FROM changes WHERE account=? AND seq=? AND op=?');
  const head=db.prepare('SELECT op FROM changes WHERE account=? AND object=? AND conflict=0 ORDER BY seq DESC LIMIT 1');
  const insert=db.prepare('INSERT INTO changes(account,device,op,object,parent,payload,conflict) VALUES(?,?,?,?,?,?,?)');
  const pull=db.prepare('SELECT seq,op,object,parent,payload,conflict FROM changes WHERE account=? AND seq>? ORDER BY seq LIMIT 8');
  function accept({account,device},message){
    const row=frame(message);
    const previous=receipt.get(account,row.op);
    if(previous){
      check(previous.device===device&&previous.object===row.object&&row.parent===previous.parent&&previous.payload===row.payload);
      return {op:row.op,conflict:previous.conflict};
    }
    const parent=head.get(account,row.object)?.op??null;
    const conflict=Number(parent!==row.parent);
    insert.run(account,device,row.op,row.object,row.parent,row.payload,conflict);
    return {op:row.op,conflict};
  }
  const server=createServer({requestTimeout:5000},async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'});res.end(JSON.stringify(value));};
    if(directory&&req.url==='/v1/status'&&req.method==='HEAD'&&!req.headers.origin){
      res.writeHead(204,{'Cache-Control':'no-store','Connection':'close','X-Platinum-Sync':'1'});res.end();return;
    }
    const auth=digest((req.headers.authorization??'').replace(/^Bearer /,''));
    const identity=()=>registry.get(auth)??directory?.lookup(auth);
    const route=/^\/v1\/(link|identity|devices|approve|invite|withdraw|revoke|received)$/.exec(req.url)?.[1];
    const canJoin=directory&&(route==='link'||route==='identity');
    if(!/^Bearer [a-f0-9]{64}$/.test(req.headers.authorization??'')||(!canJoin&&!identity()))return send(403,{error:'access'});
    if(req.headers.origin||req.method!=='POST'||req.headers['content-type']!=='application/json')return send(400,{error:'format'});
    try{
      let length=0;const parts=[];
      for await(const part of req){length+=part.length;check(length<=3*1024*1024);parts.push(part);}
      const data=JSON.parse(Buffer.concat(parts).toString('utf8')),who=identity();
      if(directory&&route)return send(200,directory.call(route,auth,data));
      if(!who)return send(403,{error:'access'});
      // An upgraded client pins its last acknowledged operation on every
      // request, including the first POST after a relay restart.
      const anchor=req.headers['x-platinum-checkpoint'];
      if(anchor!==undefined){
        const m=/^([1-9][0-9]{0,15})-([a-f0-9]{64})$/.exec(anchor);
        if(!m||!Number.isSafeInteger(Number(m[1]))||!confirmed.get(who.account,Number(m[1]),m[2]))
          return send(409,{error:'cursor'});
      }
      if(req.url==='/v1/push'){
        check(Array.isArray(data)&&data.length>0&&data.length<=8);
        return send(200,atomic(db,()=>data.map(row=>accept(who,row))));
      }
      if(req.url==='/v1/pull'){
        check(Number.isSafeInteger(data.after)&&data.after>=0);
        if(data.after&&!db.prepare('SELECT 1 FROM changes WHERE account=? AND seq=?').get(who.account,data.after))
          return send(409,{error:'cursor'});
        return send(200,pull.all(who.account,data.after));
      }
      return send(404,{error:'route'});
    }catch{send(400,{error:'invalid'});}
  });
  server.listen(port,'127.0.0.1');
  try{await once(server,'listening');}catch(e){db.close();throw e;}
  return {
    url:'http://127.0.0.1:'+server.address().port,
    bootstrap:()=>directory?.bootstrap(),
    count:()=>db.prepare('SELECT COUNT(*) AS n FROM changes').get().n,
    revoke(token){registry.delete(digest(token));},
    async close(){await new Promise(r=>server.close(r));db.close();}
  };
}
