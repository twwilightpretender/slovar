interface TextRun {offsets:Uint32Array}
type Boundary={run:number;offset:number};

// PDF.js runs are emitted in extraction order. The offsets are monotone,
// but line breaks leave gaps and whitespace trimming creates duplicates.
// A start belongs to the next selectable character, an end may equal the
// length of the previous run. Do not retain DOM nodes in a second index.
export function pdfBoundary(items:readonly TextRun[],position:number,side:'start'|'end',
 available:(index:number)=>boolean,from=0):Boundary|undefined{
 let lo=from,hi=items.length;
 while(lo<hi){
   const mid=(lo+hi)>>>1,values=items[mid].offsets;
   if(values[values.length-1]<position)lo=mid+1;else hi=mid;
 }
 for(let i=lo;i<items.length;i++){
   const values=items[i].offsets;
   if(values[0]>position)return;
   if(!available(i))continue;
   let a=0,b=values.length-(side==='start'?1:0);
   while(a<b){
     const mid=(a+b)>>>1;
     if(values[mid]<position)a=mid+1;else b=mid;
   }
   if(values[a]===position&&(side==='end'||a<values.length-1))return {run:i,offset:a};
 }
}

// Import and display must normalize exactly the same way. Only a displayed
// page needs per-character coordinates for selection and citation ranges.
export function pageText(source:readonly {str:string;hasEOL:boolean}[],withOffsets=true){
  let raw='';const starts:number[]=[];
  for(const item of source){
    if(withOffsets)starts.push(raw.length);
    raw+=item.str;
    if(item.hasEOL)raw+='\n';
  }
  const keep=withOffsets?new Uint8Array(raw.length):undefined;
  let start=0,clean='';
  while(start<raw.length){
    const nl=raw.indexOf('\n',start),end=nl<0?raw.length:nl;
    const line=raw.slice(start,end).trimEnd();
    clean+=line.replaceAll('\u0000','');
    if(keep)for(let i=start;i<start+line.length;i++)if(raw[i]!=='\u0000')keep[i]=1;
    if(nl>=0){
      clean+='\n';
      if(keep)keep[nl]=1;
    }
    start=end+1;
  }
  const text=clean.trim();
  if(!keep)return {text,items:[]};
  const leading=clean.length-clean.trimStart().length;
  const map=new Uint32Array(raw.length+1);let n=0;
  for(let i=0;i<=raw.length;i++){
    map[i]=Math.max(0,Math.min(text.length,n-leading));
    if(keep[i])n++;
  }
  return {text,items:source.map((item,i)=>({str:item.str,offsets:map.subarray(starts[i],starts[i]+item.str.length+1)}))};
}
