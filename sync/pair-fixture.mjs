import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {relay} from './relay.mjs';
import {session} from './session.mjs';

export const password='private beta fixture 5';
export async function pair(t){
  const root=await mkdtemp(join(tmpdir(),'platinum-beta-'));
  const server=join(root,'server');
  let stamp=Date.now();
  const api=await relay(server,[],{beta:true,now:()=>stamp});
  const port=Number(new URL(api.url).port);
  const a=session(join(root,'first'),port),b=session(join(root,'second'),port);
  let live=api;
  t.after(async()=>{a.close();b.close();await live?.close();await rm(root,{recursive:true,force:true});});
  const ticket=api.bootstrap();
  const status=await a.call('enroll',{password,name:'First',code:'PL5-'+ticket.secret});
  assert.equal(status.role,'owner');assert.equal(api.bootstrap(),undefined);
  const invite=await a.call('invite');
  const next=await b.call('enroll',{password,name:'Second',code:invite.code});
  assert.equal(next.ready,false);assert.equal(next.role,'pending');
  await assert.rejects(b.call('exchange',{entries:[]}));
  const request=(await a.call('devices')).find(d=>d.role==='pending');
  assert.equal(request.code,next.code);
  await assert.rejects(a.call('approve',{id:request.id,code:'wrong'}));
  await a.call('approve',request);
  assert.equal((await b.call('check')).ready,true);
  await assert.rejects(b.call('revoke',{id:status.id}));
  return {a,b,root,next,invite,port,
    advance(){stamp+=600001;},
    stop:async()=>{await live.close();live=null;},
    start:async()=>{live=await relay(server,[],{beta:true,port,now:()=>stamp});assert.equal(live.bootstrap(),undefined);}};
}
