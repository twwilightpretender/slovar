import {backupServer,verifyServer,restoreServer} from './server-snapshot.mjs';
async function main(){
  process.umask(0o077);
  const [action,src,dst,flag,...extra]=process.argv.slice(2);
  if(action==='verify'&&src&&process.argv.length===4)return verifyServer(src);
  if(action==='backup'&&src&&dst&&process.argv.length===5)return backupServer(src,dst);
  if(action==='restore'&&src&&dst&&!extra.length&&(flag===undefined||flag==='--keep-devices'))
    return restoreServer(src,dst,{keepDevices:flag==='--keep-devices'});
  throw Error('Usage: backup DATA NEW-SNAPSHOT | verify SNAPSHOT | restore SNAPSHOT EMPTY-DATA [--keep-devices]');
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
