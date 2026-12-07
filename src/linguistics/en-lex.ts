import {activeLexicon,readLexicalPart,type LexicalPart} from './en-lex-package';
type Sense=[string,string,number,[string,string,string,number][]];
type Group=[string,string,string[],string[],[string,number][]];
type Wordnet={version:1;words:Record<string,Sense[]>;groups:Group[];multi:Record<string,string[]>};
export type CorpusRow=[string,string,string,string,string,number,string[]];
type Corpus={version:1;words:Record<string,CorpusRow[]>};
export type Topic=[string,string,string];
export type TopicHit=[string,string,string,[string,string][]];
type Roget={version:1;topics:Topic[]};
export type SemanticLink={kind:string;words:string[];definition?:string;id?:string;pos?:string};
export type SemanticSense={lemma:string;pos:string;id:string;definitions:string[];synonyms:string[];links:SemanticLink[]};
export interface LexicalData{wordnet:{senses:SemanticSense[];multi:string[]};roget:{topics:TopicHit[];total:number};corpus:CorpusRow[]}
type DataByPart={'wordnet.gz':Wordnet;'roget.gz':Roget;'corpus.gz':Corpus};
const loaded=new Map<LexicalPart,{hash:string;base:string;value:Promise<unknown>}>();
async function data<K extends LexicalPart>(base:string,name:K):Promise<DataByPart[K]|undefined>{
 const release=await activeLexicon(base);if(!release)return;
 const hash=release.files[name];let old=loaded.get(name);
 if(!old||old.hash!==hash||old.base!==base){
  const value=readLexicalPart(base,release,name).then(p=>{
   if(!p||p.version!==1)throw Error('Неизвестный формат лексического пакета');
   if(name==='wordnet.gz'&&(!p.words||!Array.isArray(p.groups)||p.groups.length>200000||!p.multi))throw Error('Некорректный WordNet');
   if(name==='roget.gz'&&(!Array.isArray(p.topics)||p.topics.length>2000))throw Error('Некорректный Roget');
   if(name==='corpus.gz'&&!p.words)throw Error('Некорректный корпус');
   return p;
  }).catch(error=>{if(loaded.get(name)?.value===value)loaded.delete(name);throw error;});
  old={hash,base,value};loaded.set(name,old);
 }
 return await old.value as DataByPart[K];
}
const fold=(s:string)=>s.normalize('NFC').trim().replace(/[’‘ʼ]/gu,"'").toLocaleLowerCase('en');
const own=<T>(d:Record<string,T>,k:string):T|undefined=>Object.hasOwn(d,k)?d[k]:undefined;
const unique=(values:string[])=>[...new Set(values)];
function groupLink(kind:string,g:Group):SemanticLink{return {kind,words:g[3],definition:g[2].join(' · '),id:g[0],pos:g[1]};}
export async function englishLexical<K extends keyof LexicalData>(base:string,word:string,kind:K):Promise<LexicalData[K]|undefined>{
 const q=fold(word);if(!q||q.length>160)throw Error('Слишком длинный запрос');
 if(kind==='wordnet'){
  const db=await data(base,'wordnet.gz');if(!db)return;
  const senses=(own(db.words,q)||[]).flatMap(([lemma,pos,id,rels])=>{
   const g=db.groups[id];if(!g)return [];
   const links:SemanticLink[]=[];
   for(const [type,target] of g[4]){const next=db.groups[target];if(next)links.push(groupLink(type,next));}
   // Sense-level antonyms/derivation apply only to the searched lexical sense,
   // not to all members of the synset.
   for(const [type,w,p,target] of rels){const next=db.groups[target];links.push({kind:type,words:[w],pos:p,id:next?.[0],definition:next?.[2].join(' · ')});}
   return [{lemma,pos,id:g[0],definitions:g[2],synonyms:unique(g[3].filter(w=>fold(w)!==q)),links}];
  });
  return {senses,multi:own(db.multi,q)||[]} as LexicalData[K];
 }
 if(kind==='corpus'){
  const db=await data(base,'corpus.gz');return db?(own(db.words,q)||[]) as LexicalData[K]:undefined;
 }
 if(kind==='roget'){
  const db=await data(base,'roget.gz');if(!db)return;
  // Exact word/phrase boundary, no stemming and no assertion of synonymy.
  const escaped=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const match=new RegExp('(?:^|[^\\p{L}\\p{N}])'+escaped.replace(/\s+/g,'\\s+')+'(?=$|[^\\p{L}\\p{N}])','u');
  const hits=/^#\d{1,4}[a-z]?$/.test(q)?db.topics.filter(t=>t[0]===q.slice(1)):db.topics.filter(t=>match.test(fold(t[1]+' '+t[2]))).sort((a,b)=>Number(fold(b[1])===q)-Number(fold(a[1])===q));
  const titles=new Map(db.topics.map(t=>[t[0],t[1]]));
  const topics:TopicHit[]=hits.slice(0,100).map(([id,title,body])=>{
   const refs=[...new Set([...body.matchAll(/&c\s*(?:\([^)]{1,120}\)\s*)?(\d{1,4}[a-z]?)\b/g)].map(m=>m[1]))].filter(n=>n!==id&&titles.has(n));
   return [id,title,body,refs.map(n=>[n,titles.get(n)!])];
  });
  return {topics,total:hits.length} as LexicalData[K];
 }
 throw Error('Неизвестный лексический раздел');
}
