// Shared allowlist. Keep Platinum-only choices separate from legacy appearance.
// Keep each story independent so two devices working on different lessons
// cannot overwrite one another. Only catalogue coordinates and flags are saved.
const stories=new Set(['en','fr','de'].flatMap(lang=>Array.from({length:lang==='de'?76:77},
 (_,i)=>lang+'-'+String(i+1).padStart(2,'0')+(i<10?'':'-c'))));
export const availableReader=(id:string)=>stories.has(id);
export const readKey=(id:string)=>`pd-reader-${id}` as const;
export const wordsKey=(id:string)=>`pd-words-${id}` as const;
const progress=[...stories].flatMap(id=>[readKey(id),wordsKey(id)]);
export const platinumPreferences=['pd-interface','pd-look','pd-lang','pd-pixel','pd-motion','pd-sound','pd-rating','pd-new-limit','pd-window','article-originals-v1','article-density','article-spacing','article-contrast','article-font','sidew','mainw','pd-readers-last',...progress] as const;
export type PlatinumPreference=typeof platinumPreferences[number];
export const dailyNewLimits=['10','20','40','unlimited'] as const;
export function validPlatinumPreference(key:string,value:unknown):boolean{
 if(typeof value!=='string')return false;
 if(key==='pd-readers-last')return stories.has(value);
 if(key.startsWith('pd-reader-'))return stories.has(key.slice(10))&&(value==='1'||value==='0');
 if(key.startsWith('pd-words-'))return stories.has(key.slice(9))&&/^[01]{10}$/.test(value);
 if(key==='pd-window')return ['auto','day','evening'].includes(value);
 if(key==='article-density')return ['book','compact'].includes(value);
 if(key==='article-font')return ['auto','serif','sans'].includes(value);
 if(key==='article-spacing')return ['auto','tight','normal','loose'].includes(value);
 if(key==='article-contrast')return ['normal','high'].includes(value);
 if(key==='article-originals-v1'){
   if(value.length>102400||new TextEncoder().encode(value).length>102400)return false;
   try{
     const ids:unknown=JSON.parse(value);
     return Array.isArray(ids)&&ids.length<=1000&&new Set(ids).size===ids.length&&
       ids.every(id=>typeof id==='string'&&id.trim()&&id.length<=1024&&!/[\u0000-\u001f\u007f]/.test(id));
   }catch{return false;}
 }
 if(key==='pd-new-limit')return dailyNewLimits.some(limit=>limit===value);
 if(key==='pd-look')return ['platinum','classic','graphite','paper','forest','ocean','sakura','sunset','night','violet'].includes(value);
 if(key==='pd-interface')return value==='platinum'||value==='classic';
 if(key==='pd-lang')return value==='ru'||value==='en';
 if(['pd-pixel','pd-motion','pd-sound','pd-rating'].includes(key))return value==='0'||value==='1';
 if(key==='sidew'||key==='mainw')return /^\d{1,4}$/.test(value)&&Number(value)>=(key==='sidew'?64:520)&&Number(value)<=(key==='sidew'?640:9999);
 return false;
}
