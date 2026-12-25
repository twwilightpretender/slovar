'use strict';
// Keep only counters from a fixed vocabulary. No raw exception messages,
// clipboard data, document titles, user paths or search terms in the report.
const fs=require('node:fs');
const path=require('node:path');
const events=['interrupted','renderer','memory','startup','files','backup','update','dictionary','book','ui'];
function health(profile){
  const filename=path.join(profile,'desktop-session.json');
  const counts=Object.fromEntries(events.map(event=>[event,0]));
  let previous;
  try{previous=JSON.parse(fs.readFileSync(filename,'utf8'));}catch{}
  const interrupted=previous?.running===true;
  // Skip the automatic retry only if the previous session failed on startup.
  const safe=interrupted&&previous.starting===true;
  let starting=true,running=true,retried=false;
  function persist(){
    try{
      fs.writeFileSync(filename+'.tmp',JSON.stringify({starting,running}),{mode:0o600,flush:true});
      fs.renameSync(filename+'.tmp',filename);
    }catch{/* An unwritable preferences directory must not prevent startup. */}
  }
  function record(event){
    if(Object.hasOwn(counts,event))counts[event]++;
  }
  if(interrupted)record('interrupted');
  persist();
  return {
    safe,interrupted,record,
    ready(){starting=false;persist();},
    finish(){running=false;persist();},
    retry(reason){
      record(reason==='oom'?'memory':'renderer');
      if(!running||retried)return false;
      retried=true;starting=true;persist();return true;
    },
    report(version,client,metrics){
      return {format:'platinum-diagnostic-v1',version,client,
        platform:process.platform,arch:process.arch,electron:process.versions.electron,
        memoryMiB:Math.round(metrics.reduce((n,m)=>n+(m.memory?.workingSetSize||0),0)/1024),
        safeStart:safe,events:{...counts}};
    }
  };
}
module.exports={health};
