// One exchange at a time. This scheduler owns no credentials and never makes
// network requests itself. A foreground action can take over at any time.
export function automaticSync({events=window,selected,capture,exchange,plan,canApply,notify,cancel,
  period=60000,delay=2400}){
  let timer,active,pending=false,stopped=false,failures=0;
  function schedule(ms){
    clearTimeout(timer);
    if(!stopped)timer=setTimeout(tick,ms);
  }
  function wake(){
    if(active)pending=true;
    else schedule(delay);
  }
  function update(status,details={}){
    if(!stopped)notify({status,...details});
  }
  async function cycle(){
    const snapshot=await capture(selected);
    if(stopped)return;
    const remote=await exchange(snapshot.entries,selected);
    if(stopped||remote.stopped)return;
    if(remote.revoked||remote.blocked||remote.offline&&!remote.retryable){
      update(remote.historyChanged?'history':remote.revoked?'revoked':'blocked');
      detach();return;
    }
    if(remote.offline){
      failures++;
      update('offline',{count:remote.pending});return;
    }
    failures=0;
    if(remote.conflicts.length){
      update('conflict',{count:remote.conflicts.length});return;
    }
    // A quiet poll needs no second copy of the user's library. Project
    // the archive only when the server has a new or differing record.
    if(remote.records&&!remote.pending){
      const local=new Map(snapshot.entries);
      if(remote.records.every(([k,v])=>local.has(k)&&JSON.stringify(v)===JSON.stringify(local.get(k)))){
        const count=remote.suppressed?.length??0;
        update(count?'skipped':'synced',{count,time:remote.last});return;
      }
    }
    const change=await plan(snapshot,remote);
    if(stopped)return;
    const count=change.diff.length;
    if(count&&change.hasChanges){
      if(!canApply()){update('waiting',{count});return;}
      await change.apply(()=>!stopped&&canApply());
      return;
    }
    const missing=change.unmatched.length+(remote.suppressed?.length??0);
    update(missing?'skipped':'synced',{count:missing,time:remote.last});
  }
  function tick(){
    if(stopped||active)return;
    active=cycle().catch(error=>{
      failures++;
      update(error.message==='busy'?'waiting':'error');
    }).finally(()=>{
      active=null;
      schedule(pending?delay:failures?Math.min(period,5000*2**Math.min(4,failures-1)):period);
      pending=false;
    });
  }
  const triggers=['online','platinum-study-saved','reader-known-changed','platinum-sync-dirty'];
  function detach(){
    stopped=true;clearTimeout(timer);
    for(const name of triggers)events.removeEventListener(name,wake);
    events.removeEventListener('pagehide',detach);
  }
  for(const name of triggers)events.addEventListener(name,wake);
  events.addEventListener('pagehide',detach);
  schedule(delay);
  return async()=>{
    detach();
    if(active){
      await cancel().catch(()=>{});
      await active;
    }
  };
}
