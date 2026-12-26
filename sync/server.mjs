// Run from a private directory on the test host with Node.js 24.
import {relay} from './relay.mjs';
import {mkdirSync,lstatSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
process.umask(0o077);
const folder=resolve(process.argv[2]||'Platinum-Beta-Data');
const port=Number(process.env.PLATINUM_BETA_PORT||50431);
const codeFile=process.env.PLATINUM_OWNER_FILE;
const interactive=process.stdin.isTTY===true&&process.stdout.isTTY===true;
const ownerFileRequired='Set PLATINUM_OWNER_FILE to a new private file for first registration outside an interactive terminal';
let api;
try{
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');
  mkdirSync(folder,{mode:0o700,recursive:true});
  const dir=lstatSync(folder);
  if(!dir.isDirectory()||process.platform!=='win32'&&(dir.mode&0o077)!==0)throw Error('Use a private directory (0700)');
  const items=readdirSync(folder);
  if(items.some(name=>name.startsWith('.preparing-')||name==='snapshot.sqlite')||
     items.length&&!items.includes('relay.sqlite'))throw Error('Expected empty directory or existing relay');
  for(const name of items.filter(name=>name.startsWith('relay.sqlite'))){
    const info=lstatSync(join(folder,name));
    if(!info.isFile()||info.nlink!==1||name==='relay.sqlite'&&!info.size)throw Error('Invalid database file');
  }
  const database=join(folder,'relay.sqlite');
  if(!codeFile&&!interactive){
    // A service may restart a provisioned relay. Never rotate an outstanding
    // owner ticket just because a first launch has no private output channel.
    if(!items.includes('relay.sqlite'))throw Error(ownerFileRequired);
    const db=new DatabaseSync(database,{readOnly:true});
    try{
      if(!db.prepare("SELECT 1 FROM members WHERE role='owner'").get())throw Error(ownerFileRequired);
    }finally{db.close();}
  }
  api=await relay(database,[],{beta:true,port});
  const ticket=api.bootstrap();
  if(ticket&&!codeFile&&!interactive)throw Error(ownerFileRequired);
  if(ticket&&codeFile)writeFileSync(codeFile,'PL5-'+ticket.secret+'\n',{flag:'wx',mode:0o600,flush:true});
  // The launcher may stop this instance as soon as it sees the status.
  let closing=false;
  for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>{
    if(closing)return;
    closing=true;
    void api.close().then(()=>process.exit(0));
  });
  console.log('Platinum closed beta · '+api.url);
  if(!ticket)console.log('Владелец уже зарегистрирован / Owner already registered');
  else if(codeFile)console.log('Код записан в личный файл на 10 минут / Owner code saved to private file, valid for 10 minutes');
  else console.log('Одноразовый код владельца на 10 минут / Owner code valid for 10 minutes\nPL5-'+ticket.secret);
}catch(error){
  if(api)await api.close();
  const reason=error.code==='EADDRINUSE'?'Port already in use':
    error.code==='EEXIST'?'Owner code file must be new':
    [ownerFileRequired,'Invalid port','Use a private directory (0700)','Expected empty directory or existing relay','Invalid database file'].includes(error.message)?error.message:
    'Check the database, private directory and file permissions';
  console.error('Server failed to start. '+reason);
  process.exitCode=1;
}
