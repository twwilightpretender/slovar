import {activePlus,readPlusPart,type PlusPart} from './en-plus-package';
export type DerivationEdge=[string,string,string,string,string,'prefix'|'suffix'];
export type Segmentation=[string,string,string,string];
export type MorphologyEvidence={edges:DerivationEdge[];segments:Segmentation[]};
type XmlNode=[string,Record<string,string>,XmlNode[]];
export type VerbFrame={description:Record<string,string>;examples:string[];syntax:XmlNode[];semantics:XmlNode[]};
export type VerbClass={id:string;parent:string|null;members:Record<string,string>[];roles:XmlNode[];frames:VerbFrame[]};
export type VerbMembership={member:VerbClass;parents:VerbClass[]};
export type AcademicEntry=[string,string];
export interface PlusData{phonetics:string[];morphy:MorphologyEvidence;verbnet:VerbMembership[];academic:AcademicEntry[]}
const parts:Record<keyof PlusData,PlusPart>={phonetics:'phonetics.gz',morphy:'morphy.gz',verbnet:'verbnet.gz',academic:'academic.gz'};
const loaded=new Map<PlusPart,{hash:string;base:string;value:Promise<unknown>}>();
const own=<T>(d:Record<string,T>,k:string)=>Object.hasOwn(d,k)?d[k]:undefined;
const fold=(s:string)=>s.normalize('NFC').trim().replace(/[’‘ʼ]/gu,"'").toLocaleLowerCase('en');
type WordDB<T>={version:1;words:Record<string,T>};
type MorphyDB={version:1;edges:DerivationEdge[];index:Record<string,number[]>;segments:Record<string,Segmentation[]>};
type VerbDB=WordDB<string[]>&{classes:Record<string,VerbClass>};
async function read(base:string,part:PlusPart){
 const release=await activePlus(base);if(!release)return;
 const hash=release.files[part];let old=loaded.get(part);
 if(!old||old.hash!==hash||old.base!==base){
  const value=readPlusPart(base,release,part).then(p=>{
   if(!p||p.version!==1)throw Error('Неизвестный формат расширенного пакета');
   if(part==='morphy.gz'){
    if(!Array.isArray(p.edges)||p.edges.length>350000||!p.index||!p.segments)throw Error('Некорректный MorphyNet');
   }else if(!p.words||(part==='verbnet.gz'&&!p.classes))throw Error('Некорректный расширенный пакет');
   return p;
  }).catch(e=>{if(loaded.get(part)?.value===value)loaded.delete(part);throw e;});
  old={hash,base,value};loaded.set(part,old);
 }
 return old.value;
}
export async function englishPlus<K extends keyof PlusData>(base:string,word:string,kind:K):Promise<PlusData[K]|undefined>{
 if(!Object.hasOwn(parts,kind))throw Error('Неизвестный раздел');
 const q=fold(word);if(!q||q.length>160)throw Error('Некорректный запрос');
 const raw=await read(base,parts[kind]);if(!raw)return;
 if(kind==='phonetics')return (own((raw as WordDB<string[]>).words,q)||[]) as PlusData[K];
 if(kind==='academic')return (own((raw as WordDB<AcademicEntry[]>).words,q)||[]) as PlusData[K];
 if(kind==='morphy'){
  const db=raw as MorphyDB;
  return {edges:(own(db.index,q)||[]).map(i=>db.edges[i]).filter(Boolean),segments:own(db.segments,q)||[]} as PlusData[K];
 }
 if(kind==='verbnet'){
  const db=raw as VerbDB;
  // No inferred class memberships. Display direct class and the ancestor
  // chain separately instead of flattening inherited and observed information.
  const result=(own(db.words,q)||[]).flatMap(id=>{
   const member=own(db.classes,id);if(!member)return [];
   const seen=new Set([id]),parents:VerbClass[]=[];
   let next=member.parent;
   while(next&&!seen.has(next)&&parents.length<20){
    seen.add(next);const c=own(db.classes,next);if(!c)break;parents.push(c);next=c.parent;
   }
   return [{member,parents}];
  });
  return result as PlusData[K];
 }
 throw Error('Неизвестный раздел');
}
