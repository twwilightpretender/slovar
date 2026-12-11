import {checkFiles,flag,type DiagnosticReport} from '../core/dictionary-diagnostics';
import type {Source} from '../core/protocol';
import type {Reader} from '../readers/types';
import {key} from '../core/normalize';

interface Index {
  // An index scoped to one source uses record numbers as ordinals.
  order:Uint32Array; keys:string[]; dict?:Uint16Array; entry?:Uint32Array; lowerBound:(key:string)=>number;
  hasLooseResource:(name:string)=>boolean;
}
type Progress=(phase:'index'|'articles',done:number,total:number)=>void;
const yieldTask=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

export async function inspectDictionary(source:Source,reader:Reader|null,supported:boolean,di:number,
  generation:number,sampleLimit:number,index:Index,active:()=>boolean,progress:Progress,
  sampleVisible=false):Promise<DiagnosticReport>{
  if(![0,16,64].includes(sampleLimit))throw Error('Invalid diagnostic sample');
  const records=reader?.headwords.length??null;
  const r:DiagnosticReport={version:1,sourceId:source.id,format:source.format,generation,
    reader:reader?'ready':supported?'failed':'unsupported',records,indexComplete:false,visible:0,hidden:0,
    sampleLimit,sampleSlots:Math.min(sampleLimit,records??0),attempted:0,skippedHidden:0,cancelled:false,
    resources:reader&&sampleLimit&&source.format==='dsl'&&!source.aux['files.zip']?'dsl-loose-presence':'unverified',
    resourceChecks:0,skippedResourceRefs:0,findings:{}};
  checkFiles(r,source);
  if(!reader)return r;
  let previous:string|undefined;
  const {order,keys,dict,entry}=index;
  let deadline=performance.now()+12;
  for(let p=0;p<order.length;p++){
    if((p&1023)===0&&performance.now()>=deadline){
      progress('index',p,order.length);await yieldTask();
      if(!active()){r.cancelled=true;return r;}
      deadline=performance.now()+12;
    }
    const o=order[p];if(dict&&dict[o]!==di)continue;
    const i=entry?.[o]??o;
    if(reader.hiddenEntries?.[i]){r.hidden++;continue;}
    r.visible++;
    const h=reader.headwords[i];
    if(/^(?:[0-9]{6,}|(?=[a-f0-9]*[0-9])[a-f0-9]{12,})$/i.test(h))flag(r,'opaque',i);
    if(h.includes('\uFFFD'))flag(r,'headingReplacement',i);
    if(previous===keys[o])flag(r,'sameKey',i);
    previous=keys[o];
  }
  r.indexComplete=true;
  const population=sampleVisible?r.visible:reader.headwords.length;
  const hidden=sampleVisible?reader.hiddenEntries:undefined;
  r.sampleSlots=Math.min(sampleLimit,population);
  let visibleOrdinal=0,nextRecord=0;
  for(let slot=0;slot<r.sampleSlots;slot++){
    progress('articles',slot,r.sampleSlots);await yieldTask();
    if(!active()){r.cancelled=true;break;}
    let i=Math.floor(slot*(population-1)/Math.max(1,r.sampleSlots-1));
    if(hidden){
      while(hidden[nextRecord]||visibleOrdinal<i){
        if(!hidden[nextRecord])visibleOrdinal++;
        nextRecord++;
      }
      i=nextRecord++;
      visibleOrdinal++;
    }
    if(reader.hiddenEntries?.[i]){r.skippedHidden++;continue;}
    r.attempted++;
    let html:string;
    try{html=await reader.read(i);}catch{flag(r,'articleRead',i);continue;}
    if(!active()){r.cancelled=true;break;}
    if(html.includes('\uFFFD'))flag(r,'articleReplacement',i);
    if(r.resources==='dsl-loose-presence'){
      // These tags come from dslToHtml, never from untrusted arbitrary HTML formats.
      // Only plain local names, no entity decoding, no resource bytes or network reads.
      let checked=0;
      for(const match of html.matchAll(/(?:<img data-res="([^"]*)"|<span class="snd" data-snd="([^"]*)")>/g)){
        const name=match[1]??match[2];
        if(checked===8||!/^([\w .-]+\/)*[\w .-]+$/.test(name)){r.skippedResourceRefs++;continue;}
        checked++;r.resourceChecks++;
        if(!index.hasLooseResource(name))flag(r,'missingResource',i);
      }
    }
    const link=/^@@@LINK=(.+)/.exec(html.trim());
    if(!link)continue;
    // Match readEntry: exact spelling wins over the first normalized match.
    const name=link[1].trim(),k=key(name);
    let exact=0,total=0;
    for(let p=index.lowerBound(k);p<order.length&&keys[order[p]]===k;p++){
      const o=order[p];if(dict&&dict[o]!==di)continue;
      total++;if(reader.headwords[entry?.[o]??o]===name)exact++;
    }
    if(!total)flag(r,'missingRedirect',i);
    else if((exact||total)>1)flag(r,'ambiguousRedirect',i);
  }
  return r;
}
