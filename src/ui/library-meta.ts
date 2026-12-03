import { guessLang } from './layout';
export const languages:Record<string,string>={fr:'Французский',de:'Немецкий',en:'Английский',ru:'Русский',la:'Латынь',grc:'Греческий',other:'Не определён'};
export const types:Record<string,string>={translation:'Переводной',definition:'Толковый',philosophy:'Философия / гуманитарные науки',historical:'Исторический',etymology:'Этимологический',thesaurus:'Тезаурус',usage:'Сочетаемость / употребление',other:'Не определён'};
export interface Metadata{from:string;to:string;type:string}
const aliases:Record<string,string>={fr:'fr',fra:'fr',fre:'fr',french:'fr',francais:'fr',franzosisch:'fr','фр':'fr','франц':'fr','французский':'fr',de:'de',deu:'de',ger:'de',german:'de',deutsch:'de','нем':'de','немецкий':'de',en:'en',eng:'en',english:'en',englisch:'en','англ':'en','анг':'en','английский':'en',ru:'ru',rus:'ru',russian:'ru',russisch:'ru','рус':'ru','русс':'ru','русский':'ru',la:'la',lat:'la',latin:'la',grc:'grc',greek:'grc'};
const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const a=Object.keys(aliases).sort((a,b)=>b.length-a.length).join('|');
const pair=new RegExp('(?:^|[^\\p{L}])('+a+')[-_–]('+a+')(?!\\p{L})','gu');
const key='library-meta-v1';
const saved:Record<string,Metadata>=Object.create(null);
try{const data=JSON.parse(localStorage.getItem(key)||'{}');for(const [id,m] of Object.entries(data))if(m&&typeof m==='object'&&Object.hasOwn(languages,(m as Metadata).from)&&Object.hasOwn(languages,(m as Metadata).to)&&Object.hasOwn(types,(m as Metadata).type))saved[id]=m as Metadata;}catch{}
export function inferredMetadata(id:string,title:string,declared?:string,thesaurus=false):Metadata{
 const path=fold(id),name=fold(title),both=path+' '+name;
 // Prefer actual title and main filename over containing folder.
 const matches=[...name.matchAll(pair),...path.split(/[\\/]/).at(-1)!.matchAll(pair),...path.matchAll(pair)];
 const from=matches[0]?aliases[matches[0][1]]:/dornseiff/.test(both)?'de':guessLang(id+' '+title,declared);
 const to=matches[0]?aliases[matches[0][2]]:'other';
 let type='other';
 if(thesaurus||/thesaur|synonym|synonym|синоним|тезаурус|dornseiff/.test(both))type='thesaurus';
 else if(/philosoph|philosophie|философ|rhetor|риторик|sociolog|социолог/.test(both))type='philosophy';
 else if(/etymolog|etymologisch|етимолог|этимолог|kluge|pfeifer/.test(both))type='etymology';
 else if(/historisch|historical|historique|grimm|littr|историчес|\boed\b/.test(both))type='historical';
 else if(/collocation|wortprofil|stilworterbuch|usage|сочетаемост|фразеолог|idiom/.test(both))type='usage';
 else if(to!=='other'&&to!==from)type='translation';
 else if(from===to||/universalworterbuch|grand robert|толков|webster|dwds|dictionary of english|deutsches worterbuch/.test(both))type='definition';
 return {from:Object.hasOwn(languages,from)?from:'other',to,type};
}
export function metadata(id:string,inferred:Metadata){return {value:saved[id]||inferred,manual:Object.hasOwn(saved,id)};}
export function setMetadata(id:string,m:Metadata|undefined){if(m)saved[id]=m;else delete saved[id];try{localStorage.setItem(key,JSON.stringify(saved));return true;}catch{return false;}}
