import {preferenceGet,preferenceSet} from '../private/profile-storage';
import { guessLang } from './layout';
export const languages:Record<string,string>={fr:'Французский',de:'Немецкий',en:'Английский',ru:'Русский',la:'Латынь',grc:'Греческий',other:'Не определён'};
export const types:Record<string,string>={translation:'Переводной',definition:'Толковый',philosophy:'Философия / гуманитарные науки',historical:'Исторический',etymology:'Этимологический',synonyms:'Синонимы / антонимы',thesaurus:'Тезаурус',usage:'Сочетаемость / употребление',other:'Не определён'};
export interface Metadata{from:string;to:string;type:string;bidirectional?:boolean}
const aliases:Record<string,string>={fr:'fr',fra:'fr',fre:'fr',french:'fr',francais:'fr',franzosisch:'fr','фр':'fr','франц':'fr','французский':'fr',de:'de',deu:'de',ger:'de',german:'de',deutsch:'de','нем':'de','немецкий':'de',en:'en',eng:'en',english:'en',englisch:'en','англ':'en','анг':'en','английский':'en',ru:'ru',rus:'ru',russian:'ru',russisch:'ru','рус':'ru','русс':'ru','русский':'ru',la:'la',lat:'la',latin:'la',grc:'grc',greek:'grc',gre:'grc',ell:'grc',el:'grc',latein:'la',griechisch:'grc',grec:'grc'};
const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const a=Object.keys(aliases).sort((a,b)=>b.length-a.length).join('|');
const pair=new RegExp('(?:^|[^\\p{L}])('+a+')\\s*[-_–→↔]\\s*('+a+')(?!\\p{L})','gu');
const key='library-meta-v1';
const saved:Record<string,Metadata>=Object.create(null);
try{const data=JSON.parse(preferenceGet(key)||'{}');for(const [id,m] of Object.entries(data))if(m&&typeof m==='object'&&Object.hasOwn(languages,(m as Metadata).from)&&Object.hasOwn(languages,(m as Metadata).to)&&Object.hasOwn(types,(m as Metadata).type)&&((m as Metadata).bidirectional===undefined||typeof (m as Metadata).bidirectional==='boolean'))saved[id]=m as Metadata;}catch{}
export function inferredMetadata(id:string,title:string,declared?:string,thesaurus=false):Metadata{
 const path=fold(id),name=fold(title),both=path+' '+name;
 const folders=path.split(/[\\/]/).slice(0,-1);
 const curatedPair=folders.includes('bilingual')?folders.flatMap(f=>[...f.matchAll(pair)])[0]:undefined;
 const folderLanguage=folders.map(f=>({english:'en',french:'fr',german:'de',russian:'ru',latin:'la',greek:'grc','ancient greek':'grc'} as Record<string,string>)[f]).find(Boolean);
 // Explicit curated direction wins over inconsistent legacy conversion metadata.
 const matches=[...(curatedPair?[curatedPair]:[]),...name.matchAll(pair),...path.split(/[\\/]/).at(-1)!.matchAll(pair),...path.matchAll(pair)];
 let from=matches[0]?aliases[matches[0][1]]:/dornseiff/.test(both)?'de':folderLanguage||guessLang(id+' '+title,declared);
 let to=matches[0]?aliases[matches[0][2]]:folderLanguage&&folders.some(f=>['monolingual','historical','etymology','grammar & usage','thesauri'].includes(f))?from:'other';
 // Source-specific corrections require identifying names, never a generic Bodydata filename.
 if(/pechoin/.test(both)&&/larousse/.test(both)&&/\.dsl(?:\.dz)?$/.test(path)){from='fr';to='fr';}
 else if(/oxford[ -]?duden/.test(both)&&!/concise/.test(both)&&!curatedPair){from='en';to='de';}
 else if(/oxford german dictionary/.test(both)&&/body[ ._-]?data\.ifo$/.test(path)){from='de';to='en';}
 else if(/pons/.test(both)&&/gro(?:ß|ss)worterbuch/.test(both)&&/body[ ._-]?data\.ifo$/.test(path)){from='de';to='fr';}
 // Known English usage editions remain identifiable when only their own
 // folder (rather than the full curated library) was selected.
 if(/oxford collocations\.mdx$|the bbi combinatory dictionary of english\.mdx$/.test(path)){from='en';to='en';}
 else if(/eng-rus_combinatory_x5\.dsl(?:\.dz)?$/.test(path)){from='en';to='ru';}
 else if(/longman activator 2th edition\.mdx$|merriam-webster's new dictionary of synonyms\.mdx$/.test(path)){from='en';to='en';}
 let type='other';
 if(/\blongman\s+activator\b/.test(both))type='usage';
 else if(/\b(?:synonyms?|synonymes?|antonyms?|antonymes?|synonymworterbuch)\b|синоним|антоним/.test(both))type='synonyms';
 else if(/thesaur|тезаурус|dornseiff/.test(both)||folders.includes('thesauri'))type='thesaurus';
 else if(/philosoph|philosophie|философ|rhetor|риторик|sociolog|социолог/.test(both))type='philosophy';
 else if(folders.includes('etymology')||/etymolog|etymologisch|етимолог|этимолог|kluge|pfeifer/.test(both))type='etymology';
 else if(folders.includes('historical')||/historisch|historical|historique|grimm|littr|историчес|oxford english dictionary(?! of)|\boed(?:\b|\d)/.test(both))type='historical';
 else if(folders.includes('grammar & usage')||/combinatory|collocation|wortprofil|stilworterbuch|usage|сочетаемост|фразеолог|idiom/.test(both))type='usage';
 else if(to!=='other'&&to!==from)type='translation';
 else if(folders.includes('monolingual')||from===to||/universalworterbuch|grand robert|толков|webster|dwds|dictionary of english|deutsches worterbuch/.test(both))type='definition';
 if(type==='other'&&thesaurus)type='thesaurus';
 if(from==='other'&&to==='other'&&type==='definition'&&!folders.includes('monolingual'))type='other';
 if(from!=='other'&&to==='other'&&!folders.includes('bilingual')&&/oxford english dictionary(?! of)|grimm|grand robert|deutsches universalworterbuch|dwds|dornseiff|merriam-webster.*synonyms/.test(both))to=from;
 const bidirectional=/↔|oxford german dictionary.*body[ ._-]?data\.ifo|pons.*gro(?:ß|ss)worterbuch.*body[ ._-]?data\.ifo|larousse chambers|camen22ge|lingvo12\(derude\)|de-en and en-de|deutsch-franzosisch-deutsch|english-german german-english|german-russian russian-german/.test(both);
 return {from:Object.hasOwn(languages,from)?from:'other',to,type,...(bidirectional&&from!==to&&to!=='other'?{bidirectional:true}:{})};
}
export function metadata(id:string,inferred:Metadata){return {value:saved[id]||inferred,manual:Object.hasOwn(saved,id)};}
export function setMetadata(id:string,m:Metadata|undefined){if(m)saved[id]=m;else delete saved[id];try{preferenceSet(key,JSON.stringify(saved));return true;}catch{return false;}}
