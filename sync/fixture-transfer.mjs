// Dev-only acceptance bridge. All files come from two isolated synthetic profiles.
import {relay} from './relay.mjs';
import {device,random} from './device.mjs';
import {collect,preview} from './profile.mjs';
import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {openAsBlob} from 'node:fs';
import assert from 'node:assert/strict';

const directory=process.argv[2];
if(!directory||process.env.PLATINUM_LAB_FIXTURE!=='1')throw Error('Use desktop/test/sync_lab.py');
const path=name=>join(directory,name);
const clients=['from','to'].map(device=>({account:'fixture',device,token:random()}));
const key=randomBytes(32);
const api=await relay(path('relay.sqlite'),clients);
const [a,b]=clients.map(c=>device(path(c.device+'.sqlite'),{...c,key}));
try{
  const consent={reading:true,cards:true,notes:true};
  const cards=JSON.parse(await readFile(path('from/roundtrip.json'),'utf8'));
  const original=await openAsBlob(path('from/roundtrip.slovar-archive'));
  const target=await openAsBlob(path('to.slovar-archive'));
  const entries=await collect(cards,original,consent);
  a.queueAll(entries);
  await a.exchange(api.url);
  await b.exchange(api.url);
  const out=await preview({...cards,cards:[]},target,b.state(),consent);
  assert.deepEqual(out.unmatched,[]);
  assert.equal(out.study.cards.length,10);
  assert.equal(api.count(),entries.size);
  await writeFile(path('preview.json'),JSON.stringify(out.study),{flag:'wx',mode:0o600});
  await writeFile(path('preview.slovar-archive'),out.reader.stream(),{flag:'wx',mode:0o600});
  console.log('Transferred',entries.size,'encrypted records on loopback');
}finally{a.close();b.close();await api.close();}
