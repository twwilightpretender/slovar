// Optional, first-party, coarse usage counters. No words, excerpts, URLs or deck names.
export const USAGE_KEYS=['search','converted','sessions','activeSeconds','created','remembered','forgotten','studyStart','studyComplete','mode_search','mode_library','mode_linguistics','mode_reader','mode_cards','mode_compare','mode_settings'] as const;
export type UsageKey=typeof USAGE_KEYS[number];
export type UsageBatch={session:string;seq:number;counts:Partial<Record<UsageKey,number>>;sources:[string,number][];cardSources:[string,number][]};

const codes=new Set(['en','fr','de','ru','la','grc']);
const folders:Record<string,string>={english:'en',french:'fr',german:'de',russian:'ru',latin:'la',greek:'grc','ancient greek':'grc'};
export function catalogueLanguage(id:string,declared?:string){
 const parts=id.toLowerCase().split(/[\\/]/),i=parts.indexOf('bilingual');
 if(i>=0){const m=/^(en|fr|de|ru|la|grc)-(en|fr|de|ru|la|grc)$/.exec(parts[i+1]||'');if(m)return m[1];}
 if(declared&&codes.has(declared.toLowerCase()))return declared.toLowerCase();
 for(const part of parts.slice(0,-1))if(Object.hasOwn(folders,part))return folders[part];
 return 'other';
}
