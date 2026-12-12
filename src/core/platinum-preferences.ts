// Shared allowlist. Keep Platinum-only choices separate from legacy appearance.
export const platinumPreferences=['pd-interface','pd-look','pd-lang','pd-pixel','pd-motion','pd-sound','pd-rating','pd-new-limit','sidew','mainw'] as const;
export type PlatinumPreference=typeof platinumPreferences[number];
export function validPlatinumPreference(key:string,value:unknown):boolean{
 if(typeof value!=='string')return false;
 if(key==='pd-new-limit')return ['5','10','20','40'].includes(value);
 if(key==='pd-look')return ['platinum','classic','graphite','paper','forest','ocean','sakura','sunset','night','violet'].includes(value);
 if(key==='pd-interface')return value==='platinum'||value==='classic';
 if(key==='pd-lang')return value==='ru'||value==='en';
 if(['pd-pixel','pd-motion','pd-sound','pd-rating'].includes(key))return value==='0'||value==='1';
 if(key==='sidew'||key==='mainw')return /^\d{1,4}$/.test(value)&&Number(value)>=(key==='sidew'?64:520)&&Number(value)<=(key==='sidew'?640:9999);
 return false;
}
