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
