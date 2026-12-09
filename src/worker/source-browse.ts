import {browsePageSize} from '../core/protocol';

/** Worker-owned order: duplicate labels keep their original entry indices. */
export class SourceBrowse {
 private order?:Uint32Array;
 private language='';
 private filtered?:{query:string;order:Uint32Array};
 constructor(private words:readonly string[],private hidden?:Uint8Array){}
 page(offset:number,prefix:string,locale:string){
  const language=['fr','de','en','ru','la','grc'].includes(locale)?locale:'en';
  let order=this.language===language?this.order:undefined;
  if(!order){
   const collator=new Intl.Collator(language,{usage:'sort',sensitivity:'variant',numeric:false});
   order=this.hidden?Uint32Array.from(this.words.map((_,i)=>this.hidden![i]?-1:i).filter(i=>i>=0)):Uint32Array.from({length:this.words.length},(_,i)=>i);
   order.sort((a,b)=>collator.compare(this.words[a],this.words[b])||a-b);
   this.order=order;this.language=language;this.filtered=undefined;
  }
  const q=prefix.slice(0,100).normalize('NFC').toLocaleLowerCase(language).trim();
  const start=Math.max(0,Math.floor(Number.isFinite(offset)?offset:0));
  let matching=order;
  if(q){
   if(this.filtered?.query!==q){
    const hits=new Uint32Array(order.length);let n=0;
    for(const entry of order)if(this.words[entry].normalize('NFC').toLocaleLowerCase(language).startsWith(q))hits[n++]=entry;
    this.filtered={query:q,order:hits.subarray(0,n)};
   }
   matching=this.filtered.order;
  }
  const items=Array.from(matching.subarray(start,start+browsePageSize),entry=>({entry,h:this.words[entry]}));
  return {total:matching.length,offset:start,items};
 }
}
