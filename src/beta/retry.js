// One explicit opt-in covers only the current outbox, in this window. A
// restored SSH tunnel need not trigger 'online', so also try with backoff.
export function retryOutbox(call,finish,target=window){
  let timer,flight,attempts=0,stopped=false;
  function detach(){
    stopped=true;
    clearTimeout(timer);
    target.removeEventListener('online',wake);
    target.removeEventListener('pagehide',stop);
  }
  function schedule(){
    timer=setTimeout(wake,Math.min(60000,5000*2**attempts));
  }
  async function wake(){
    if(flight||stopped)return;
    clearTimeout(timer);
    attempts++;
    let result;
    try{
      flight=call('retry');
      result=await flight;
    }catch{result={offline:true};}
    finally{flight=null;}
    if(stopped)return;
    if(result.retryable&&result.pending&&attempts<10)return schedule();
    detach();
    finish(result);
  }
  async function stop(){
    detach();
    if(flight)await Promise.allSettled([flight,call('stopRetry')]);
  }
  target.addEventListener('online',wake);
  target.addEventListener('pagehide',stop);
  schedule();
  return stop;
}
