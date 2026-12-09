import {preferenceGet,preferenceSet} from '../private/profile-storage';
import type {Metadata} from './library-meta';
import {languages,inferredMetadata} from './library-meta';
import type {Collection} from './library-collections';

export interface CatalogRow {id:string;name:string;original:string;protectedName:boolean;declared?:string;meta:Metadata;manual:boolean;count?:number;status:string}
export interface Proposal extends CatalogRow {suggestion:string;reason:string;review:boolean;proposedMeta:Metadata}
interface Catalog {names:Record<string,string>;groups:Collection[];academic:boolean;members:string[]}
interface State {current:Catalog;previous:Catalog|null}
const KEY='smart-librarian-v1';
const empty=():Catalog=>({names:{},groups:[],academic:false,members:[]});
function valid(v:unknown):v is Catalog{
 if(!v||typeof v!=='object')return false;
 const c=v as Catalog;
 return !!c.names&&typeof c.names==='object'&&!Array.isArray(c.names)&&Object.values(c.names).every(n=>typeof n==='string'&&n.length<=80)&&
 Array.isArray(c.groups)&&c.groups.every(g=>g&&/^lib:smart-(fr|de|en|ru|la|grc|other)$/.test(g.id)&&typeof g.name==='string'&&Array.isArray(g.members)&&g.members.every(x=>typeof x==='string'))&&
 typeof c.academic==='boolean'&&Array.isArray(c.members)&&c.members.every(x=>typeof x==='string');
}
let state:State={current:empty(),previous:null};
try{const v=JSON.parse(preferenceGet(KEY)||'null');if(v&&valid(v.current)&&(v.previous===null||valid(v.previous)))state=v;}catch{}
function persist(next:State){try{preferenceSet(KEY,JSON.stringify(next));state=next;memberSet=new Set(next.current.members);return true;}catch{return false;}}
export const smartName=(id:string)=>Object.hasOwn(state.current.names,id)?state.current.names[id]:undefined;
export const smartGroups=()=>state.current.groups;
export const canUndoSmart=()=>state.previous!==null;
let memberSet=new Set(state.current.members);
export const smartAcademic=(id:string)=>state.current.academic&&memberSet.has(id);
export const smartAcademicActive=()=>state.current.academic;
export const stopSmartAcademic=()=>!state.current.academic||persist({...state,current:{...state.current,academic:false}});
export const undoSmart=()=>state.previous!==null&&persist({current:state.previous,previous:null});

const clean=(s:string)=>s.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/gu,' ').trim();
const stripFormat=(s:string)=>s.replace(/\s*\((?:MDX|DSL|StarDict|SLOB|GLS|BGL)(?:,\s*variants)?\)\s*$/i,'').replace(/\s*\(([^()]*)[,]\s*(?:MDX|DSL|StarDict|SLOB|GLS|BGL)\)\s*$/i,' ($1)').trim();
const technical=(s:string)=>/[_]|[\u3400-\u9fff]|\bbody[ ._-]?data\b|^stardict$|^title\b|\bv\d+[_\d]*\b/i.test(s);
const short=(s:string)=>clean(s).length<=80&&clean(s).length>2;
const label=(s:string)=>stripFormat(clean(s)).replace(/\s+-\s+/g,' — ');
const categoryNames=new Set(['bilingual','monolingual','historical','etymology','grammar & usage','thesauri','philosophy','english','french','german','latin & greek','russian']);
export function propose(r:CatalogRow):Proposal{
 let suggestion=r.name,reason='Сохранено существующее название';
 if(r.protectedName)reason='Ручное или локальное название защищено';
 else{
  const path=r.id.split('/'),file=path.pop()||'',base=file.replace(/\.(?:mdx|dsl(?:\.dz)?|ifo|slob|bgl|gls)$/i,'');
  const curated=path.some(x=>categoryNames.has(x.toLowerCase()));
  // Recognizable source-specific spelling, not a generic brand or filename guess.
  if(/^OED2024.?(?:V2)\(/iu.test(base)){suggestion='Oxford English Dictionary (2nd ed., conversion 2024)';reason='Известный идентификатор конверсии OED';}
  else{
   const parent=path.at(-1)||'';
   const meaningful=curated&&parent&&!categoryNames.has(parent.toLowerCase())&&!/^[a-z]{2,3}[-_][a-z]{2,3}$/i.test(parent)&&!technical(parent)&&short(label(parent));
   if(meaningful&&(technical(r.original)||r.original===base||r.original.length<8)){suggestion=label(parent);reason='Название из структурированного каталога';}
   else if(!technical(r.original)&&short(r.original)){suggestion=label(r.original);reason='Метаданные словаря';}
   else if(technical(r.original)&&!technical(base)&&short(base)){suggestion=label(base);reason='Читаемое имя файла';}
   else reason='Недостаточно данных — оставлено как есть';
  }
 }
 if(!short(suggestion))suggestion=r.name;
 const proposedMeta=r.manual||suggestion===r.name?r.meta:inferredMetadata(r.id,suggestion,r.declared,r.meta.type==='thesaurus');
 const review=!r.protectedName&&(reason.startsWith('Недостаточно')||technical(suggestion))||proposedMeta.from==='other'||proposedMeta.to==='other'||proposedMeta.type==='other';
 return {...r,suggestion,reason,review,proposedMeta};
}
const rank:Record<string,number>={definition:0,historical:1,etymology:2,philosophy:3,usage:4,synonyms:5,thesaurus:6,translation:7,other:8};
export function academicRank(m:Metadata){return rank[m.type]??9;}
export function academicCompare(a:{meta:Metadata;name:string},b:{meta:Metadata;name:string}){return academicRank(a.meta)-academicRank(b.meta)||a.name.localeCompare(b.name,undefined,{sensitivity:'base'});}
export function createLanguageGroups(rows:CatalogRow[]):Collection[]{
 return Object.entries(languages).flatMap(([lang,name])=>{
  const members=rows.filter(r=>r.meta.from===lang||(r.meta.bidirectional&&r.meta.to===lang)).map(r=>r.id);
  return members.length?[{id:'lib:smart-'+lang,name:'Авто · '+name,members}]:[];
 });
}
export function selectedCatalog(rows:Proposal[],selected:Set<string>){return rows.map(r=>!r.protectedName&&selected.has(r.id)?{...r,name:r.suggestion,meta:r.proposedMeta}:r);}
export function applySmart(rows:Proposal[],selected:Set<string>,groups:boolean,academic:boolean){
 const currentIds=new Set(rows.map(r=>r.id));
 const names=Object.fromEntries(Object.entries(state.current.names).filter(([id])=>!currentIds.has(id)));
 for(const r of rows)if(!r.protectedName&&selected.has(r.id)&&r.suggestion!==r.name&&short(r.suggestion))names[r.id]=r.suggestion;
 // Preserve existing generated labels on an unchanged, unselected source.
 for(const r of rows)if(!Object.hasOwn(names,r.id)&&Object.hasOwn(state.current.names,r.id))names[r.id]=state.current.names[r.id];
 const current:Catalog={names,groups:groups?createLanguageGroups(selectedCatalog(rows,selected)):state.current.groups,academic,members:rows.map(r=>r.id)};
 return persist({current,previous:state.current});
}
export function removeSmartGroup(id:string){return persist({...state,current:{...state.current,groups:state.current.groups.filter(g=>g.id!==id)}});}
