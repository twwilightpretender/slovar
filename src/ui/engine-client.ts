import type {Req,Res} from '../core/protocol';
/** A dead worker must settle every caller. Recovery is an explicit new session. */
export class EngineClient {
  private worker?:Worker;
  private failure?:Error;
  private pending=new Map<number,{resolve:(r:Res)=>void;reject:(e:Error)=>void}>();
  constructor(private create:()=>Worker,private receive:(m:Res)=>void,private failed:(e:Error)=>void) {}
  private fail(error:Error) {
    if(this.failure)return;
    this.failure=error; this.worker?.terminate(); this.worker=undefined;
    for(const request of this.pending.values())request.reject(error);
    this.pending.clear(); this.failed(error);
  }
  restart() {
    this.worker?.terminate(); this.worker=undefined;
    for(const request of this.pending.values())request.reject(new Error('Dictionary source changed'));
    this.pending.clear(); this.failure=undefined;
  }
  private start() {
    if(this.failure)throw this.failure;
    if(this.worker)return this.worker;
    const worker=this.create(); this.worker=worker;
    worker.onmessage=({data:m}:MessageEvent<Res>)=>{
      if(this.worker!==worker)return;
      if(m.t==='dict'||m.t==='ft'||m.t==='diagnostic-progress') { this.receive(m); return; }
      const request=this.pending.get(m.id); this.pending.delete(m.id);
      if(m.t==='fail')request?.reject(new Error(m.message));else request?.resolve(m);
    };
    worker.onerror=event=>{event.preventDefault();if(this.worker===worker)this.fail(new Error(event.message||'Dictionary worker failed'));};
    worker.onmessageerror=()=>{if(this.worker===worker)this.fail(new Error('Dictionary worker message could not be read'));};
    return worker;
  }
  post(message:Req) { try { this.start().postMessage(message); } catch(error) { this.fail(error instanceof Error?error:new Error(String(error))); } }
  call<T extends Res>(message:Req):Promise<T> {
    return new Promise<Res>((resolve,reject)=>{
      this.pending.set(message.id,{resolve,reject});
      if(this.failure){this.pending.delete(message.id);reject(this.failure);return;}
      this.post(message);
    }) as Promise<T>;
  }
}
