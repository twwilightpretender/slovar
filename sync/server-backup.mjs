import {backupServer,verifyServer,restoreServer} from './server-snapshot.mjs';
async function main(){
  process.umask(0o077);
  const [action,src,...args]=process.argv.slice(2);
  const usage='Usage: backup DATA NEW-SNAPSHOT | verify SNAPSHOT [--sha256 HEX] | restore SNAPSHOT EMPTY-DATA [--sha256 HEX] [--keep-devices]';
  if(!src)throw Error(usage);
  const dst=action==='verify'?null:args.shift();
  if(action==='backup'&&dst&&!args.length)return backupServer(src,dst);
  if(action!=='verify'&&(action!=='restore'||!dst||dst.startsWith('--')))throw Error(usage);
  const options={};
  while(args.length){
    const flag=args.shift();
    if(flag==='--keep-devices'&&action==='restore'&&!options.keepDevices)options.keepDevices=true;
    else if(flag==='--sha256'&&options.sha256===undefined&&args.length)options.sha256=args.shift();
    else throw Error(usage);
  }
  return action==='verify'?verifyServer(src,options):restoreServer(src,dst,options);
}
try{
  const {events,devices,sha256}=await main();
  console.log('OK · events='+events+' · devices='+devices+(sha256?' · SHA-256='+sha256:''));
}catch(error){
  // No storage paths, SQL values, machine names, tokens or passwords in logs.
  const reason=error.code==='EEXIST'?'Destination already exists':
    error.code==='ENOENT'?'Source or parent directory missing':
    error.code==='ENOSPC'?'Insufficient space':
    /^(Expected |Invalid relay |One registered |Snapshot |Destination |Directory changed |Restore target |Usage: )/.test(error.message)?error.message:
    'Check the snapshot, database and private directory permissions';
  console.error('Operation failed. '+reason);
  process.exitCode=1;
}
