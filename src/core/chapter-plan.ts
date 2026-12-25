import type {Flashcard} from './flashcards';
import type {ReaderDocument} from '../ui/reader-files';

export interface Chapter {
  title:string;
  docs:ReaderDocument[];
  start?:number;
  end?:number;
}

// Keep local offsets relative to the unchanged TXT. Only use explicit
// headings, never arbitrary line breaks or short capitalized sentences.
export function chapterIndex(docs:ReaderDocument[],active:string,text:string,offset:number){
  const current=docs.find(d=>d.id===active);
  if(!current)throw Error('Missing active document');
  const chapters:Chapter[]=[];
  if(current.book){
    const id=current.book.id;
    const all=docs.filter(d=>d.book?.id===id).sort((a,b)=>a.book!.number-b.book!.number);
    for(const [i,d] of all.entries()){
      const b=d.book!;
      if(b.total!==all.length||b.number!==i+1)throw Error('Missing section');
      if(b.part===1)chapters.push({title:b.chapter,docs:[]});
      const block=chapters.at(-1),first=block?.docs[0]?.book;
      if(!block||b.part!==block.docs.length+1||first&&(b.path!==first.path||b.totalParts!==first.totalParts))throw Error('Invalid split chapter');
      block.docs.push(d);
    }
    if(chapters.some(c=>c.docs.length!==c.docs[0].book!.totalParts))throw Error('Missing chapter part');
  }else{
    const heading=/^[ \t]*(?:(?:chapter|part|chapitre|partie|kapitel|teil|глава|часть)[ \t]+(?:\d{1,5}|[ivxlcdm]{1,14}|one|two|three|four|five|six|seven|eight|nine|ten|premier|première|eins|zwei|drei)(?=$|[ \t:.,—–-])|(?:\d{1,5}|[ivxlcdm]{1,14})\.?[ \t]+kapitel(?=$|[ \t:.,—–-]))[^\n\r]{0,112}$/gimu;
    for(const hit of text.matchAll(heading)){
      // Avoid merging the entire remaining text into a misleading "last"
      // chapter in a document with thousands of possible headings.
      if(chapters.length>=2000){chapters.length=0;break;}
      if(hit.index>0&&!chapters.length&&text.slice(0,hit.index).trim())
        chapters.push({title:current.title,docs:[current],start:0});
      const last=chapters.at(-1);
      if(last)last.end=hit.index;
      chapters.push({title:hit[0].trim(),docs:[current],start:hit.index});
    }
    if(!chapters.length)chapters.push({title:current.title,docs:[current],start:0});
  }
  const i=chapters.findIndex(c=>c.docs.some(d=>d.id===active)&&(c.end===undefined||offset<c.end));
  return {chapters,current:i,selected:Math.min(i+1,chapters.length-1)};
}

// Never split a word. Avoid rescanning every suffix of a very long,
// unbroken string (for example an OCR error) with an end-anchored regex.
export function readingSample(text:string,limit:number){
  if(text.length<=limit)return text;
  let end=limit;
  if(!/\s/u.test(text[end]))while(end>0&&!/\s/u.test(text[end-1]))end--;
  return text.slice(0,end);
}

// A long TXT is a single document, often with credits at the beginning.
// Spread the reading-path budget across the body and ending too. A cut
// through a token removes it from the passage rather than creating a word.
export function routePassages(text:string,slots:number){
  const limit=2400;
  if(text.length<=slots*limit)return {samples:[text],partial:false};
  const samples:string[]=[];
  for(let i=0;i<slots;i++){
    const offset=Math.floor((text.length-limit)*(slots===1?0.5:i/(slots-1)));
    let start=offset;
    const end=offset+limit;
    if(start>0&&!/\s/u.test(text[start-1])){
      while(start<end&&!/\s/u.test(text[start]))start++;
    }
    const sample=readingSample(text.slice(start,end+1),end-start);
    if(sample.trim())samples.push(sample);
  }
  return {samples,partial:true};
}

const dayKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');

// Date each word once, on its second recorded successful answer. Old
// profiles can have only the last few daily rows. Avoid inventing dates.
export function growth(records:Iterable<{key:string;stats:Flashcard['stats']}>,today=new Date()){
  const end=dayKey(today),days=new Map<string,number>();
  for(let i=27;i>=0;i--){
    const date=new Date(today);
    date.setDate(today.getDate()-i);
    days.set(dayKey(date),0);
  }
  const events=new Map<string,string|null>();
  for(const {key,stats} of records){
    if(!key||!stats||stats.remembered<2||events.get(key)===null)continue;
    let count=stats.remembered-stats.days.reduce((n,day)=>n+day[1],0);
    if(count<0||count>=2){events.set(key,null);continue;}
    for(const [day,ok] of [...stats.days].sort(([a],[b])=>a.localeCompare(b))){
      count+=ok;
      if(count<2)continue;
      if(day<=end&&(!events.has(key)||day<events.get(key)!))events.set(key,day);
      break;
    }
  }
  const months=new Map<string,number>();
  for(let i=11;i>=0;i--)months.set(dayKey(new Date(today.getFullYear(),today.getMonth()-i,1)).slice(0,7),0);
  let recent=0,unplaced=0;
  for(const day of events.values()){
    if(!day){unplaced++;continue;}
    if(days.has(day)){recent++;days.set(day,days.get(day)!+1);}
    const month=day.slice(0,7);
    if(months.has(month))months.set(month,months.get(month)!+1);
  }
  return {recent,unplaced,months,days};
}

export function estimateDays(words:number,perDay:number){
  if(!Number.isFinite(words)||words<0||!Number.isFinite(perDay)||perDay<=0)return;
  return Math.ceil(words/perDay);
}

// Each step assumes only the vocabulary required to reach the previous
// target. Prefer smaller vocabularies to learn, then familiar text, then
// books in progress. Never write these simulated marks into the profile.
export interface Step {id:string;words:{word:string;count:number}[];progress:number}
export function readingRoute(works:Step[],known:ReadonlySet<string>,goal:number,limit=5){
  const simulation=new Set(known),pool=works.filter(w=>w.words.length).map(w=>({
    ...w,words:[...w.words].sort((a,b)=>b.count-a.count)
  }));
  const route:{id:string;learn:number;coverage:number;projected:number;examples:string[]}[]=[];
  for(let i=0;i<limit&&pool.length;i++){
    const choices=pool.map(({id,words,progress},index)=>{
      let total=0,covered=0,base=0;
      const learn:string[]=[];
      for(const row of words){
        total+=row.count;
        if(known.has(row.word))base+=row.count;
        if(simulation.has(row.word))covered+=row.count;
      }
      const projected=covered/total;
      for(const row of words){
        if(covered*100>=goal*total)break;
        if(!simulation.has(row.word)){learn.push(row.word);covered+=row.count;}
      }
      return {id,index,learn,coverage:base/total,projected,progress};
    }).sort((a,b)=>a.learn.length-b.learn.length||b.projected-a.projected||b.progress-a.progress);
    const chosen=choices[0];
    pool.splice(chosen.index,1);
    for(const key of chosen.learn)simulation.add(key);
    route.push({id:chosen.id,learn:chosen.learn.length,coverage:chosen.coverage,projected:chosen.projected,examples:chosen.learn.slice(0,4)});
  }
  return route;
}
