import {spelling} from './normalize';
export const MAX_COVERAGE_TYPES=100000,MAX_COVERAGE_TOKENS=2500000,MAX_COVERAGE_CHARS=20000000,MAX_COVERAGE_SOURCES=128;
export interface CoverageSection {title:string;text:string;id?:string;group?:string;parts?:{id:string;start:number}[]}
export interface CoverageBook {title:string;author?:string;language?:string;sections:CoverageSection[]}
export interface CoverageWord {word:string;count:number;sections:Map<number,number>;contexts:{section:number;start:number;end:number}[];lemmas?:string[]}
export interface CoverageCorpus {words:CoverageWord[];tokens:number;sectionTokens:number[]}
export const coverageSpelling=(s:string)=>spelling(s).replace(/[\u00ad\u200b]/gu,'');
export function* tokenizeCoverage(text:string){
 for(const match of text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}\u00ad]*(?:['’‘ʼ‐‑-][\p{L}\p{M}\p{N}\u00ad]+)*/gu))if(/\p{L}/u.test(match[0]))yield match;
}
export async function collectCoverage(sections:CoverageSection[],checkpoint:()=>Promise<void>=async()=>{}):Promise<CoverageCorpus>{
 const words=new Map<string,CoverageWord>(),sectionTokens:number[]=[];
 let tokens=0,chars=0;
 for(const [section,{text}] of sections.entries()){
  chars+=text.length;if(chars>MAX_COVERAGE_CHARS)throw Error('Text exceeds 20 million characters');
  let count=0;
  for(const match of tokenizeCoverage(text)){
   const word=coverageSpelling(match[0]);
   // Do not silently drop long words; the entire analysis is rejected at its explicit limits.
   if(word.length>512)throw Error('A word exceeds 512 characters');
   if(++tokens>MAX_COVERAGE_TOKENS)throw Error('Text exceeds 2.5 million word tokens');
   count++;
   let row=words.get(word);
   if(!row){if(words.size>=MAX_COVERAGE_TYPES)throw Error('Text exceeds 100,000 distinct word forms');row={word,count:0,sections:new Map(),contexts:[]};words.set(word,row);}
   row.count++;row.sections.set(section,(row.sections.get(section)||0)+1);
   if(row.contexts.length<3)row.contexts.push({section,start:match.index,end:match.index+match[0].length});
   if(tokens%20000===0)await checkpoint();
  }
  sectionTokens.push(count);await checkpoint();
 }
 return {words:[...words.values()].sort((a,b)=>b.count-a.count||a.word.localeCompare(b.word)),tokens,sectionTokens};
}
// 0 absent, 1 possible lemma, 2 normalized spelling, 3 literal spelling (case-insensitive).
export function summarizeCoverage(corpus:CoverageCorpus,matrix:Uint8Array,n:number){
 const dicts=Array.from({length:n},()=>({exactTypes:0,exactTokens:0,normalizedTypes:0,normalizedTokens:0,types:0,tokens:0,uniqueTypes:0,uniqueTokens:0}));
 const chapters=corpus.sectionTokens.map(tokens=>({tokens,exact:0,normalized:0,possible:0}));
 let exactTypes=0,exactTokens=0,normalizedTypes=0,normalizedTokens=0,types=0,tokens=0;
 const best=new Uint8Array(corpus.words.length),sourceCounts=new Uint16Array(corpus.words.length);
 for(let i=0;i<corpus.words.length;i++){
  const row=corpus.words[i];let max=0,found=0,last=-1;
  for(let d=0;d<n;d++){
   const code=matrix[i*n+d];if(!code)continue;
   found++;last=d;max=Math.max(max,code);
   const v=dicts[d];v.types++;v.tokens+=row.count;
   if(code>=2){v.normalizedTypes++;v.normalizedTokens+=row.count;}
   if(code===3){v.exactTypes++;v.exactTokens+=row.count;}
  }
  best[i]=max;sourceCounts[i]=found;
  if(found===1){dicts[last].uniqueTypes++;dicts[last].uniqueTokens+=row.count;}
  if(max){types++;tokens+=row.count;}
  if(max>=2){normalizedTypes++;normalizedTokens+=row.count;}
  if(max===3){exactTypes++;exactTokens+=row.count;}
  if(max)for(const [section,count] of row.sections){chapters[section].possible+=count;if(max>=2)chapters[section].normalized+=count;if(max===3)chapters[section].exact+=count;}
 }
 return {exactTypes,exactTokens,normalizedTypes,normalizedTokens,types,tokens,dicts,chapters,best,sourceCounts};
}
export function csvCell(value:string|number){
 let s=String(value);if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
