// Plain values shared by the reader, archive validation and synthetic tests.
// Dates are local calendar dates, elapsed times are monotonic milliseconds.
export type ReadingTime=[day:string,id:string,ms:number];
export interface ShelfPosition {progress:number;updated:number;finished:boolean;edition?:string}
export const clockKey='reader-reading-time-v1', shelfKey='reader-shelf-v1:';
export const validShelfId=(id:unknown):id is string=>typeof id==='string'&&
  /^(?:legacy|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.test(id);
export function validPosition(value:unknown):value is ShelfPosition{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const item=value as ShelfPosition;
  return Object.keys(item).every(k=>['progress','updated','finished','edition'].includes(k))
    &&Number.isFinite(item.progress)&&item.progress>=0&&item.progress<=1
    &&Number.isSafeInteger(item.updated)&&item.updated>=0&&item.updated<=8640000000000000
    &&typeof item.finished==='boolean'&&(item.edition===undefined||
       typeof item.edition==='string'&&/^[a-zA-Z0-9._-]{1,120}$/.test(item.edition));
}
export function validReadingTime(value:unknown):value is ReadingTime[]{
  if(!Array.isArray(value)||value.length>20000)return false;
  const unique=new Set<string>();
  for(const entry of value){
    if(!Array.isArray(entry)||entry.length!==3)return false;
    const [day,id,ms]=entry;
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)
      ||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day
      ||!validShelfId(id)||!Number.isSafeInteger(ms)||ms<1||ms>26*3600000)return false;
    if(unique.has(day+id))return false;
    unique.add(day+id);
  }
  return true;
}
const pad=(n:number)=>String(n).padStart(2,'0');
export const localDate=(d:Date)=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
export type Period='week'|'month'|'year';
export function activitySummary(entries:ReadingTime[],period:Period,today=new Date()){
  const byBook=new Map<string,number>(),days=new Set<string>();
  const monthly=period==='year';
  const total=period==='week'?7:monthly?12:30;
  const series=new Map<string,number>();
  for(let i=total-1;i>=0;i--){
    const d=new Date(today.getFullYear(),today.getMonth()-(monthly?i:0),monthly?1:today.getDate()-i,12);
    series.set(localDate(d).slice(0,monthly?7:10),0);
  }
  let elapsed=0;
  const end=localDate(today);
  for(const [date,id,ms] of entries){
    const key=monthly?date.slice(0,7):date;
    if(date>end||!series.has(key))continue;
    series.set(key,series.get(key)!+ms);
    byBook.set(id,(byBook.get(id)??0)+ms);
    days.add(date);
    elapsed+=ms;
  }
  return {elapsed,activeDays:days.size,series,byBook};
}

// Use short intervals. A timer that resumes after the laptop slept must
// never count the intervening time. Stop after a minute without interaction.
export function readingTimer(credit:(day:string,id:string,ms:number)=>void){
  let last=0,id='',activity=-Infinity;
  return (book:string,now:number,wall:number,interaction:boolean)=>{
    if(id&&book===id&&now>last&&now-last<=5000){
      const amount=Math.max(0,Math.floor(Math.min(now,activity+60000))-Math.floor(last));
      if(amount){
        const date=new Date(wall);
        const midnight=new Date(date.getFullYear(),date.getMonth(),date.getDate()).getTime();
        const earlier=Math.max(0,amount-(wall-midnight));
        if(earlier)credit(localDate(new Date(midnight-1)),id,earlier);
        if(amount>earlier)credit(localDate(date),id,amount-earlier);
      }
    }
    if(!book)activity=-Infinity;
    else if(interaction||book!==id)activity=now;
    id=book;last=now;
  };
}
