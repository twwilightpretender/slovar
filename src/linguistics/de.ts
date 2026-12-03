import { germanRelease, readGerman } from './de-package';
export type GermanPos='N'|'V'|'ADJ';
export type GermanForm=[form:string,tags:string[]];
export interface GermanAnalysis {
  lemma:string; pos:GermanPos; gender:string; source:string; forms:GermanForm[];
  matches:GermanForm[]; lemmaMatch:boolean; approximate:boolean;
}
type RecordRow=[string,GermanPos,string,string,[string,number][]];
interface Payload {version:number;tags:string[];records:RecordRow[]}
const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[’‘ʼ]/gu,"'");
const lower=(s:string)=>norm(s).toLocaleLowerCase('de');
let loaded:{hash:string;value:Promise<{payload:Payload;index:Map<string,number[]>}>}|undefined;
async function data(base:string){
  const release=await germanRelease(base);
  if(!release)return;
  if(loaded?.hash!==release.hash){
    const value=(async()=>{
      const payload:Payload=await readGerman(base,release);
      if(payload.version!==1||!Array.isArray(payload.records)||!Array.isArray(payload.tags))throw Error('Неизвестный формат немецкого пакета');
      const index=new Map<string,number[]>();
      payload.records.forEach(([lemma,,,,rows],i)=>{
        const keys=new Set([lower(lemma),...rows.map(([form])=>lower(form))]);
        for(const key of keys){
          const ids=index.get(key);
          if(ids)ids.push(i);else index.set(key,[i]);
        }
      });
      return {payload,index};
    })().catch(error=>{if(loaded?.hash===release.hash)loaded=undefined;throw error});
    loaded={hash:release.hash,value};
  }
  return loaded.value;
}
export async function analyseGerman(base:string,word:string):Promise<GermanAnalysis[]|undefined>{
  const db=await data(base);
  if(!db)return;
  const q=norm(word),key=lower(q),out:GermanAnalysis[]=[];
  for(const i of db.index.get(key)||[]){
    const [lemma,pos,gender,source,rows]=db.payload.records[i];
    const forms:GermanForm[]=rows.map(([form,id])=>[form,db.payload.tags[id].split(';')]);
    const exact=forms.filter(([form])=>norm(form)===q);
    const lemmaMatch=norm(lemma)===q;
    const matches=exact.length?exact:lemmaMatch?[]:forms.filter(([form])=>lower(form)===key);
    out.push({lemma,pos,gender,source,forms,matches,lemmaMatch:lemmaMatch||lower(lemma)===key,approximate:!exact.length&&!lemmaMatch});
  }
  return out.sort((a,b)=>Number(a.approximate)-Number(b.approximate)||Number(b.lemmaMatch)-Number(a.lemmaMatch)||a.lemma.localeCompare(b.lemma,'de'));
}
export async function germanReaderLemmas(base:string,word:string){
  const analyses=await analyseGerman(base,word);
  if(!analyses)return;
  const found=new Map<string,Set<string>>();
  for(const row of analyses){
    if(row.lemma===norm(word))continue;
    const pos={N:'Substantiv',V:'Verb',ADJ:'Adjektiv'}[row.pos];
    const categories=found.get(row.lemma)||new Set<string>();
    categories.add(pos);found.set(row.lemma,categories);
  }
  return [...found].map(([lemma,categories])=>({lemma,categories:[...categories]}));
}
