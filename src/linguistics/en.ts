import {englishPackage} from './en-package';
import type {ReaderLemma} from './languages';
export type EnglishPos='N'|'V'|'ADJ'|'ADJ/ADV'|'ADV'|'PRON'|'DET'|'MODAL';
export type EnglishSource='A'|'U'|'C';
export const englishPos:Record<EnglishPos,string>={N:'Noun · существительное',V:'Verb · глагол',ADJ:'Adjective · прилагательное','ADJ/ADV':'Adjective / adverb · категория не уточнена',ADV:'Adverb · наречие',PRON:'Pronoun · местоимение / определитель',DET:'Article · артикль',MODAL:'Modal auxiliary · модальный глагол'};
export interface EnglishForm{form:string;tag:string;source:EnglishSource;note?:string}
export interface EnglishAnalysis{lemma:string;pos:EnglishPos;forms:EnglishForm[];matches:EnglishForm[];lemmaMatch:boolean;approximate:boolean}
type Row=[string,number,number,string?];
type RecordRow=[string,EnglishPos,Row[]];
interface Payload{version:1;tags:string[];sources:EnglishSource[];records:RecordRow[]}
const norm=(s:string)=>s.normalize('NFC').trim().replace(/[’‘ʼ]/gu,"'").replace(/\s+/gu,' ');
const lower=(s:string)=>norm(s).toLocaleLowerCase('en');
const tagsAllowed=new Set('BASE SG PL POS CMPR SPRL 3SG ING PST PP PRS1 PRSOTHER PST13 PSTOTHER IRREALIS MODAL MODAL_ALT SUBJ OBJ POSSDET POSS REFL'.split(' '));
let loaded:{hash:string;base:string;value:Promise<{payload:Payload;index:Map<string,number|number[]>;hash:string}>}|undefined;
function validate(value:unknown):Payload{
 const p=value as Payload;
 if(!p||p.version!==1||!Array.isArray(p.tags)||!p.tags.length||p.tags.length>64||p.tags.some(t=>!tagsAllowed.has(t))||!Array.isArray(p.sources)||p.sources.join(',')!=='A,U,C'||!Array.isArray(p.records)||p.records.length>600000)throw Error('Неизвестный формат английского пакета');
 for(const r of p.records){
  if(!Array.isArray(r)||r.length!==3||typeof r[0]!=='string'||!r[0]||r[0].length>100||!Object.hasOwn(englishPos,r[1])||!Array.isArray(r[2])||!r[2].length||r[2].length>200)throw Error('Некорректная английская парадигма');
  for(const f of r[2])if(!Array.isArray(f)||f.length<3||f.length>4||typeof f[0]!=='string'||!f[0]||f[0].length>100||!Number.isInteger(f[1])||f[1]<0||f[1]>=p.tags.length||!Number.isInteger(f[2])||f[2]<0||f[2]>=p.sources.length||(f[3]!==undefined&&(typeof f[3]!=='string'||f[3].length>200)))throw Error('Некорректная английская форма');
 }
 return p;
}
async function data(base:string){
 const release=await englishPackage.release(base);
 if(!release)return;
 if(loaded?.hash!==release.hash||loaded.base!==base){
  const value=(async()=>{
   const payload=validate(await englishPackage.read(base,release));
   const index=new Map<string,number|number[]>();
   payload.records.forEach(([lemma,,forms],id)=>{
    for(const k of new Set([lower(lemma),...forms.map(f=>lower(f[0]))])){
     const old=index.get(k);
     if(old===undefined)index.set(k,id);else if(Array.isArray(old))old.push(id);else index.set(k,[old,id]);
    }
   });
   return {payload,index,hash:release.hash};
  })().catch(error=>{if(loaded?.value===value)loaded=undefined;throw error;});
  loaded={hash:release.hash,base,value};
 }
 return loaded.value;
}
export async function analyseEnglish(base:string,word:string):Promise<EnglishAnalysis[]|undefined>{
 const db=await data(base);if(!db)return;
 const q=norm(word);if(!q||q.length>100)return [];
 const ids=db.index.get(lower(q));if(ids===undefined)return [];
 const out=(Array.isArray(ids)?ids:[ids]).map(i=>{
  const [lemma,pos,rows]=db.payload.records[i];
  const forms:EnglishForm[]=rows.map(([form,tag,source,note])=>({form,tag:db.payload.tags[tag],source:db.payload.sources[source],note}));
  const exact=forms.filter(f=>norm(f.form)===q);
  const matches=exact.length?exact:forms.filter(f=>lower(f.form)===lower(q));
  return {lemma,pos,forms,matches,lemmaMatch:lower(lemma)===lower(q),approximate:!exact.length&&norm(lemma)!==q};
 });
 return out.sort((a,b)=>Number(a.approximate)-Number(b.approximate)||Number(b.lemmaMatch)-Number(a.lemmaMatch)||a.lemma.localeCompare(b.lemma,'en')||a.pos.localeCompare(b.pos));
}
export async function englishReaderLemmas(base:string,word:string):Promise<ReaderLemma[]|undefined>{
 const analyses=await analyseEnglish(base,word);if(!analyses)return;
 const found=new Map<string,Set<string>>();
 for(const a of analyses){
  if(norm(a.lemma)===norm(word))continue;
  const categories=found.get(a.lemma)||new Set<string>();
  categories.add(englishPos[a.pos].split(' · ')[0]);found.set(a.lemma,categories);
 }
 return [...found].map(([lemma,categories])=>({lemma,categories:[...categories]}));
}

export interface CoverageLemmas{hash:string;lemmas:string[][]}
export async function englishCoverageLemmas(base:string,words:string[]):Promise<CoverageLemmas|undefined>{
 const db=await data(base);if(!db)return;
 return {hash:db.hash,lemmas:words.map(word=>{
  const q=lower(word);if(!q||q.length>100)return [];
  const ids=db.index.get(q);if(ids===undefined)return [];
  return [...new Set((Array.isArray(ids)?ids:[ids]).map(i=>db.payload.records[i][0]).filter(l=>lower(l)!==q))].slice(0,32);
 })};
}
