// Executable design for 0.5. In-memory only. No imports from the application,
// no network, no cryptography, no real identity or storage. Values stand for
// opaque encrypted payloads. Scope a journal to one authenticated account.
export function journal(){
  let cursor=0,floor=0;
  const receipts=new Map(),heads=new Map(),conflicts=new Map(),events=[];
  const copy=structuredClone;
  const devices=new Set();
  return {
    connect(device){
      devices.add(device);
      return {
        revoke(){devices.delete(device);},
        push(input){
          if(!devices.has(device))throw Error('revoked');
          const {op,object,base,parent=null,kind,value}=copy(input);
          if(!op||!object||typeof op!=='string'||typeof object!=='string'||
             !Number.isSafeInteger(base)||base<0||(base===0?parent!==null:typeof parent!=='string')||
             !['put','remove','grade'].includes(kind)||
             (kind==='remove'?value!==undefined:typeof value!=='string'))throw Error('invalid operation');
          const token=JSON.stringify([device,op]);
          const payload=JSON.stringify([object,base,parent,kind,value]);
          const receipt=receipts.get(token);
          if(receipt){
            if(payload!==receipt.payload)throw Error('operation id reused');
            return copy(receipt.result);
          }
          const previous=heads.get(object);
          const conflict=base!==(previous?.revision??0)||parent!==(previous?.token??null)||previous?.kind==='remove';
          const row={cursor:++cursor,object,kind,base,parent,token,conflict,value};
          if(conflict){
            // Preserve the alternate version for reconciliation. Never feed
            // an extra grade to FSRS or revive an old object automatically.
            conflicts.set(token,row);
          }else{
            row.revision=base+1;
            heads.set(object,row);
          }
          events.push(row);
          const result={cursor,conflict,token,revision:heads.get(object)?.revision??0};
          receipts.set(token,{payload,result});
          return copy(result);
        },
        pull(after){
          if(!devices.has(device))throw Error('revoked');
          if(!Number.isSafeInteger(after)||after<0||after>cursor)throw Error('invalid cursor');
          if(after<floor)return copy({cursor,snapshot:true,rows:[...heads.values(),...conflicts.values()]});
          return copy({cursor,snapshot:false,rows:events.filter(e=>e.cursor>after)});
        }
      };
    },
    compact(){floor=cursor;events.length=0;}
  };
}
