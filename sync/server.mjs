// Run from a private directory on the test host with Node.js 24.
import {relay} from './relay.mjs';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
process.umask(0o077);
const folder=resolve(process.argv[2]||'Platinum-Beta-Data');
const port=Number(process.env.PLATINUM_BETA_PORT||50431);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');
mkdirSync(folder,{mode:0o700,recursive:true});
const api=await relay(join(folder,'relay.sqlite'),[],{beta:true,port});
// The launcher may stop this instance as soon as it sees the status.
let closing=false;
for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>{
  if(closing)return;
  closing=true;
  void api.close().then(()=>process.exit(0));
});
console.log('Platinum closed beta · '+api.url);
const ticket=api.bootstrap();
if(ticket)console.log('Одноразовый код владельца на 10 минут / Owner code valid for 10 minutes\nPL5-'+ticket.secret);
else console.log('Владелец уже зарегистрирован / Owner already registered');
