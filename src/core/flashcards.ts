import type {ArticlePart} from './protocol';
// Card records are independent of dictionary HTML and existing profile keys.
export const CARD_KEY='flashcards-v1',CARD_LIMIT=1000,CARD_BYTES=512*1024;
export type Rating='again'|'hard'|'good'|'easy';
// Reserve an internal source namespace so both v1 profile stores can keep
// personal cards alongside dictionary references without a schema migration.
export const manualLanguages=['other','fr','de','en','ru','la','grc'] as const;
export type ManualLanguage=typeof manualLanguages[number];
export function manualSource(language:ManualLanguage,sourceName:string,heading:string){
 return {sourceId:'slovar:manual:'+language,sourceName,heading};
}
export function manualLanguage(sourceId:string){
 return manualLanguages.find(code=>sourceId==='slovar:manual:'+code);
}
export interface Flashcard{
 id:string;sourceId:string;sourceName:string;heading:string;entryId?:number;
 front:string;back:string;deck:string;createdAt:number;due:number;interval:number;reviews:number;
 stats?:{remembered:number;forgotten:number;last:string;days:[string,number,number][]};
}
const text=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export const validCardId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const int=(v:unknown,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const validDay=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'));
function validStats(v:Flashcard['stats']){
 return v===undefined||!!v&&typeof v==='object'&&Object.keys(v).every(k=>['remembered','forgotten','last','days'].includes(k))&&int(v.remembered,1000000)&&int(v.forgotten,1000000)&&['again','hard','good','easy'].includes(v.last)&&Array.isArray(v.days)&&v.days.length<=90&&v.days.every(d=>Array.isArray(d)&&d.length===3&&validDay(d[0])&&int(d[1],1000000)&&int(d[2],1000000))&&new Set(v.days.map(d=>d[0])).size===v.days.length;
}
export function localDay(now=Date.now()){const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
export function difficult(c:Flashcard){return c.stats?.last==='again'||c.stats?.last==='hard';}
export function forgottenToday(c:Flashcard,now=Date.now()){return !!c.stats?.days.some(d=>d[0]===localDay(now)&&d[2]>0);}
export function studyStats(cards:Flashcard[],now=Date.now()){
 const days=new Map<string,[number,number]>();let remembered=0,forgotten=0;
 for(const c of cards){remembered+=c.stats?.remembered||0;forgotten+=c.stats?.forgotten||0;for(const [d,a,b] of c.stats?.days||[]){const pair=days.get(d)||[0,0];days.set(d,[pair[0]+a,pair[1]+b]);}}
 const today=days.get(localDay(now))||[0,0];let streak=0;const day=new Date(now);
 if(!days.has(localDay(now)))day.setDate(day.getDate()-1);
 while(days.has(localDay(day.getTime()))){streak++;day.setDate(day.getDate()-1);}
 return {total:cards.length,due:cards.filter(c=>c.due<=now).length,difficult:cards.filter(difficult).length,remembered,forgotten,today:today[0]+today[1],streak,accuracy:remembered+forgotten?Math.round(100*remembered/(remembered+forgotten)):null};
}
export function validCard(v:unknown):v is Flashcard{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const c=v as Flashcard,keys=new Set(['id','sourceId','sourceName','heading','entryId','front','back','deck','createdAt','due','interval','reviews','stats']);
 return Object.keys(c).every(k=>keys.has(k))&&validCardId(c.id)&&text(c.sourceId,2048)&&text(c.sourceName,256)&&text(c.heading,512)&&(c.entryId===undefined||int(c.entryId,Number.MAX_SAFE_INTEGER))&&text(c.front,256)&&text(c.back,1200)&&text(c.deck,80)&&int(c.createdAt,8640000000000000)&&int(c.due,8640000000000000)&&int(c.interval,36500*1440)&&int(c.reviews,1000000)&&validStats(c.stats);
}
export function decodeCards(raw:string|null|undefined):Flashcard[]{
 if(!raw)return [];
 const value:unknown=JSON.parse(raw);
 if(!Array.isArray(value)||value.length>CARD_LIMIT||!value.every(validCard)||new Set(value.map(c=>c.id)).size!==value.length)throw Error('Invalid flashcard collection');
 return value;
}
export function encodeCards(cards:Flashcard[]){
 const raw=JSON.stringify(cards);
 if(cards.length>CARD_LIMIT||new TextEncoder().encode(raw).length>CARD_BYTES||!cards.every(validCard))throw Error('Flashcard storage limit');
 return raw;
}

// Only the new 5 × 29 × 20 fixed slots use this format. No arbitrary text,
// no user-selected storage keys. Existing cards stay in flashcards-v1.
export const progressKeys=Array.from({length:5},(_,i)=>'study-progress-v1-'+(i+1));
const slotPattern=/^f1a5ca4d-0100-5000-8([1-5])(?:0[1-9]|1\d|2[0-6]|3[123])-0000000000(?:0[1-9]|1\d|20)$/;
export function progressKey(id:string){
 const m=slotPattern.exec(id);
 return m?progressKeys[Number(m[1])-1]:undefined;
}
export type ProgressRow=[string,number,number,number,number,NonNullable<Flashcard['stats']>];
export function toProgress(c:Flashcard):ProgressRow{
 if(!c.stats||!progressKey(c.id)||!validCard(c))throw Error('Invalid study card');
 return [c.id,c.createdAt,c.due,c.interval,c.reviews,{...c.stats,days:c.stats.days.slice(-21)}];
}
export function validProgress(row:unknown):row is ProgressRow{
 if(!Array.isArray(row)||row.length!==6)return false;
 const [id,created,due,interval,reviews,stats]=row;
 return typeof id==='string'&&!!progressKey(id)&&int(created,8640000000000000)&&int(due,8640000000000000)
  &&int(interval,36500*1440)&&int(reviews,1000000)&&reviews>0&&!!stats&&validStats(stats)
  &&stats.days.length<=21&&stats.remembered+stats.forgotten===reviews;
}
export function decodeProgress(key:string,raw?:string|null):ProgressRow[]{
 if(raw==null)return [];
 if(raw.length>CARD_BYTES)throw Error('Flashcard storage limit');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>580||rows.some(r=>!validProgress(r)||progressKey(r[0])!==key)
  ||new Set(rows.map(r=>r[0])).size!==rows.length)throw Error('Invalid study history');
 return rows;
}
export function mergeProgress(key:string,raw:string|null|undefined,id:string,row:ProgressRow|null){
 if(!progressKeys.includes(key)||progressKey(id)!==key||row!==null&&(!validProgress(row)||row[0]!==id))throw Error('Invalid study update');
 const rows=decodeProgress(key,raw).filter(r=>r[0]!==id);
 if(row)rows.push(row);
 const value=JSON.stringify(rows);
 if(new TextEncoder().encode(value).length>CARD_BYTES)throw Error('Flashcard storage limit');
 return value;
}
export function reviewCard(c:Flashcard,rating:Rating,now=Date.now()):Flashcard{
 // Count late reviews conservatively. An early browse must not double a
 // mature interval, and a lapse needs a short successful relearning step.
 const elapsed=Math.max(0,(now-(c.due-c.interval*60000))/60000);
 const previous=c.reviews?Math.min(Math.round(c.interval*1.25),Math.round(elapsed)):c.interval;
 const interval=rating==='again'?10:rating==='hard'?Math.max(60,Math.round(previous*1.25)):rating==='good'?Math.max(1440,Math.round(previous*2)):Math.max(4320,Math.round(previous*3));
 const relearning=c.stats?.last==='again'&&rating!=='again'&&rating!=='easy';
 const scheduled=relearning?(rating==='hard'?20:60):interval;
 const minutes=Math.min(36500*1440,rating!=='again'&&now<c.due?Math.max(c.interval,scheduled):scheduled);
 const old=c.stats||{remembered:0,forgotten:0,last:rating,days:[]};
 const day=localDay(now),miss=rating==='again',days=old.days.map(d=>[...d] as [string,number,number]);
 const row=days.find(d=>d[0]===day);if(row)row[miss?2:1]++;else days.push([day,miss?0:1,miss?1:0]);
 days.sort((a,b)=>a[0].localeCompare(b[0]));
 return {...c,interval:minutes,due:now+minutes*60000,reviews:c.reviews+1,stats:{remembered:old.remembered+(miss?0:1),forgotten:old.forgotten+(miss?1:0),last:rating,days:days.slice(-90)}};
}

// Normalized search may return differently capitalized homographs. Never reopen those.
export function exactCardParts(parts:ArticlePart[],dict:number,heading:string):ArticlePart[]{
 return parts.filter(p=>p.dict===dict).map(p=>({...p,entries:p.entries.filter(e=>e.h===heading)})).filter(p=>p.entries.length>0);
}
