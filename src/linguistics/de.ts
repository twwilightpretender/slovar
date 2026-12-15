import { germanRelease, readGerman } from './de-package';
import { compounds, dePersons, type GermanGrammar, type Auxiliary, type GovernmentRow, type WikiAuxRow } from './de-grammar';
import { functionWordAnalyses } from './de-function-words';
import { correctNounGender } from './de-nouns';
import { lexicalKey,synonymIndex,splitCompound,type GermanLexicon,type Collocation } from './de-lexicon';
export type GermanPos='N'|'V'|'ADJ'|'PRON'|'DET';
export type GermanForm=[form:string,tags:string[]];
export interface GermanAnalysis {
  lemma:string; pos:GermanPos; gender:string; source:string; forms:GermanForm[];
  matches:GermanForm[]; lemmaMatch:boolean; approximate:boolean;
  aux?:Partial<Record<Auxiliary,number>>; government?:GovernmentRow[];wikiAux?:WikiAuxRow[];
  compoundMatches?:{title:string;person:string;form:string;aux?:Auxiliary}[];
  grammaticalLabel?:string;
  passive?:Record<string,number>;
}
type RecordRow=[string,GermanPos,string,string,[string,number][]];
interface Payload {version:number;tags:string[];records:RecordRow[];grammar?:GermanGrammar;lexicon?:GermanLexicon}
const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[’‘ʼ]/gu,"'");
const lower=(s:string)=>norm(s).toLocaleLowerCase('de');
let loaded:{hash:string;value:Promise<{payload:Payload;index:Map<string,number[]>;nouns:Map<string,string>;synIndex?:Map<string,number[]>}>}|undefined;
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
      const nouns=new Map<string,string>();
      for(const [lemma,pos] of payload.records)if(pos==='N'&&/^\p{Lu}[\p{L}\p{M}]+$/u.test(lemma))nouns.set(lower(lemma),lemma);
      return {payload,index,nouns,synIndex:payload.lexicon?synonymIndex(payload.lexicon.groups):undefined};
    })().catch(error=>{if(loaded?.hash===release.hash)loaded=undefined;throw error});
    loaded={hash:release.hash,value};
  }
  return loaded.value;
}
export async function analyseGerman(base:string,word:string):Promise<GermanAnalysis[]|undefined>{
  const db=await data(base);
  if(!db)return;
  const q=norm(word),key=lower(q),out:GermanAnalysis[]=functionWordAnalyses(q);
  const record=(i:number):GermanAnalysis=>{
    const [lemma,pos,originalGender,source,rows]=db.payload.records[i];
    const forms:GermanForm[]=rows.map(([form,id])=>[form,db.payload.tags[id].split(';')]);
    const gender=pos==='N'?correctNounGender(lemma,source,originalGender,forms):originalGender;
    const exact=forms.filter(([form])=>norm(form)===q);
    const lemmaMatch=norm(lemma)===q;
    const matches=exact.length?exact:lemmaMatch?[]:forms.filter(([form])=>lower(form)===key);
    return {lemma,pos,gender,source,forms,matches,lemmaMatch:lemmaMatch||lower(lemma)===key,approximate:!exact.length&&!lemmaMatch,aux:pos==='V'&&Object.hasOwn(db.payload.grammar?.aux||{},lemma)?db.payload.grammar!.aux[lemma]:undefined,government:pos==='V'&&Object.hasOwn(db.payload.grammar?.government||{},lemma)?db.payload.grammar!.government[lemma]:undefined,wikiAux:pos==='V'&&Object.hasOwn(db.payload.grammar?.wikiAux||{},lemma)?db.payload.grammar!.wikiAux![lemma]:undefined,passive:pos==='V'&&Object.hasOwn(db.payload.lexicon?.passive||{},lemma)?db.payload.lexicon!.passive[lemma]:undefined};
  };
  for(const i of db.index.get(key)||[])out.push(record(i));
  const tokens=q.split(' ');
  if(tokens.length>=2&&tokens.length<=5){
    const subjectIndices:Record<string,number[]>={ich:[0],du:[1],er:[2],sie:[2,5],es:[2],wir:[3],ihr:[4],Sie:[2,5]};
    const subject=Object.hasOwn(subjectIndices,tokens[0])?tokens[0]:lower(tokens[0]);
    const indices=Object.hasOwn(subjectIndices,subject)?subjectIndices[subject]:undefined;
    const phrase=indices?tokens.slice(1).join(' '):q;
    const phraseTokens=phrase.split(' ');
    if(phraseTokens.length>=2){
      const ids=new Set(phraseTokens.slice(-2).flatMap(t=>db.index.get(lower(t))||[]));
      for(const i of ids){
        if(db.payload.records[i][1]!=='V')continue;
        const a=record(i);
        const matches=compounds(a).flatMap(table=>table.forms.flatMap((forms,p)=>indices&&!indices.includes(p)?[]:forms.filter(f=>f===phrase).map(form=>({title:table.title,person:dePersons[p],form,aux:table.choice?.aux}))));
        if(matches.length){
          const existing=out.find(r=>r.lemma===a.lemma&&r.pos===a.pos&&r.source===a.source);
          if(existing)existing.compoundMatches=matches;
          else out.push({...a,matches:[],lemmaMatch:false,approximate:false,compoundMatches:matches});
        }
      }
    }
  }
  return out.sort((a,b)=>Number(a.approximate)-Number(b.approximate)||Number(b.lemmaMatch)-Number(a.lemmaMatch)||a.lemma.localeCompare(b.lemma,'de'));
}
export async function germanReaderLemmas(base:string,word:string){
  const analyses=await analyseGerman(base,word);
  if(!analyses)return;
  const found=new Map<string,Set<string>>();
  for(const row of analyses){
    if(row.lemma===norm(word))continue;
    const pos={N:'Substantiv',V:'Verb',ADJ:'Adjektiv',PRON:'Pronomen',DET:'Artikel'}[row.pos];
    const categories=found.get(row.lemma)||new Set<string>();
    categories.add(pos);found.set(row.lemma,categories);
  }
  return [...found].map(([lemma,categories])=>({lemma,categories:[...categories]}));
}

export async function germanLexicon(base:string,word:string){
 const db=await data(base);if(!db)return;
 const q=norm(word),lex=db.payload.lexicon;
 const analyses=await analyseGerman(base,q)||[];
 const lemmas=[...new Set(analyses.filter(a=>!a.approximate).map(a=>a.lemma))];
 const groups=db.synIndex&&lex?(db.synIndex.get(lexicalKey(q))||[]).map(i=>lex.groups[i]):undefined;
 const collocations:{lemma:string;pos:string;rows:Collocation[]}[]=[];
 if(lex){
   const keys=new Set([q,...lemmas].flatMap(l=>['NOUN','VERB','ADJ','ADV'].map(p=>l+'|'+p)));
   for(const k of keys)if(Object.hasOwn(lex.collocations,k)){
     const [lemma,pos]=k.split('|');collocations.push({lemma,pos,rows:lex.collocations[k].slice(0,100)});
   }
 }
 return {groups,lemmas,collocations,hasLexicon:!!lex,compounds:splitCompound(q,db.nouns)};
}
