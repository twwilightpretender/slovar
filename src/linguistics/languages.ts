/** Supported languages only: adding a module requires registering a descriptor,
 * package adapter, worker adapter and renderer. No inactive language placeholders. */
export const languages={
 fr:{label:'Fr',native:'Français',name:'Французский',title:'Французская морфология и спряжение',input:'Французское слово',pack:'Французский пакет',update:'Обновить французский пакет',error:'Не удалось открыть французский пакет.'},
 de:{label:'De',native:'Deutsch',name:'Немецкий',title:'Немецкая морфология и спряжение',input:'Немецкое слово',pack:'Немецкий пакет',update:'Обновить немецкий пакет',error:'Не удалось открыть немецкий пакет.'},
 en:{label:'En',native:'English',name:'Английский',title:'Английский лингвистический профиль',input:'Английское слово',pack:'Английский пакет',update:'Обновить английский пакет',error:'Не удалось открыть английский пакет.'},
 la:{label:'La',native:'Latina',name:'Латынь',title:'Латинская морфология',input:'Латинское слово',pack:'Латинский пакет',update:'Обновить латинский пакет',error:'Не удалось открыть латинский пакет.'},
 grc:{label:'Grc',native:'Ἑλληνική',name:'Древнегреческий',title:'Древнегреческая морфология',input:'Древнегреческое слово',pack:'Древнегреческий пакет',update:'Обновить древнегреческий пакет',error:'Не удалось открыть древнегреческий пакет.'},
} as const;
export type ProfileLanguage=keyof typeof languages;
export type ReaderLanguage=ProfileLanguage|'none';
export const profileLanguages=Object.keys(languages) as ProfileLanguage[];
export function isProfileLanguage(v:unknown):v is ProfileLanguage{
 return typeof v==='string'&&Object.hasOwn(languages,v);
}
export function bookLanguage(value?:string):ReaderLanguage{
 const code=value?.toLowerCase().split(/[-_]/)[0];
 return isProfileLanguage(code)?code:'none';
}
export interface ReaderLemma{lemma:string;categories:string[]}
export type Progress=(text:string)=>void;
export interface PackageStatus{installed:boolean;current:boolean}
export interface LanguagePackage{status:()=>Promise<PackageStatus>;install:(progress:Progress)=>Promise<void>}

// Plain TXT has no language metadata. Only override the reader's current
// language when several distinct function words agree in the opening text.
export function plainTextLanguage(text:string){
 const words=new Set(text.slice(0,12000).toLowerCase().match(/\p{L}+/gu));
 const markers={
  en:'the and that with was were this for from to of in on have had you she they',
  fr:'le les la des du et est dans une un avec pour sur aux que elle il qui pas',
  de:'der die das den dem ein eine und ist war mit zu von auf sich sie er nicht im',
 };
 const scores=(['en','fr','de'] as const).map(lang=>({
  lang,count:markers[lang].split(' ').filter(word=>words.has(word)).length,
 })).sort((a,b)=>b.count-a.count);
 if(scores[0].count>=3&&scores[0].count>=2*scores[1].count+2)return scores[0].lang;
}
