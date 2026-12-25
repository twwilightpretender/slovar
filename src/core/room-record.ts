// Only the best total persists. Words, grades and timestamps remain in the
// reader and study stores. The current count comes from progressSummary.
export const designKey='pd-room-design-v1',recordKey='pd-word-peak-v1',woodKey='pd-study-room';
export const finishes=[
 [0,'Дуб','Oak'],[3,'Кедр','Cedar'],[7,'Сумерки','Twilight'],[12,'Янтарь','Amber'],
] as const;
export const fabrics=[
 ['auto','Сезонная','Seasonal','',''],
 ['bay','Лагуна','Lagoon','#146f72','#88edda'],
 ['berry','Брусника','Cranberry','#a13954','#ffb79b'],
 ['plum','Черника','Blueberry','#534580','#c7b2fc'],
 ['wheat','Мёд','Honey','#af5821','#ffd955'],
] as const;
export const interiors=[
 ['auto','По сезону','By season'],['winter','Камин','Fireplace'],['spring','Тюльпаны','Tulips'],
 ['summer','Вентилятор','Fan'],['autumn','Урожай','Harvest'],['off','Без декора','No decoration'],
] as const;
const coats=['ginger','tuxedo','silver','snow','calico','siamese'] as const;
const objects=new Set(['quill','tea','ribbon','notebook','globe','ivy','stars','hourglass','butterfly',
 'clock','tomes','balloon','seal','key','moon','fish','compass','heart']);
export type Design={
 coat:typeof coats[number];fabric:typeof fabrics[number][0];interior:typeof interiors[number][0];
 hidden:string[];shelf:boolean;
};
export function readDesign(raw:string|null):Design{
 const fallback:Design={coat:'ginger',fabric:'auto',interior:'auto',hidden:[],shelf:true};
 if(!raw||raw.length>2048)return fallback;
 try{
  const v=JSON.parse(raw);
  if(!v||typeof v!=='object'||Array.isArray(v))return fallback;
  return {coat:coats.find(c=>c===v.coat)??fallback.coat,
   fabric:fabrics.find(f=>f[0]===v.fabric)?.[0]??fallback.fabric,
   interior:interiors.find(f=>f[0]===v.interior)?.[0]??fallback.interior,
   hidden:Array.isArray(v.hidden)?[...objects].filter(key=>v.hidden.includes(key)):[],
   shelf:v.shelf!==false};
 }catch{return fallback;}
}
export function availableFinish(scene:number,total:number){
 return Number.isInteger(scene)&&finishes[scene]?.[0]<=total?scene:0;
}
export function readRecord(raw:string|null){
 return raw&&/^[1-9]\d{0,7}$/.test(raw)?Number(raw):0;
}
// The first 24 bindings cover 1,000 words. After that, every 50 words
// adds a volume. Limit DOM work to one shelf even in a very large profile.
export const milestones=[1,5,10,20,30,40,50,75,100,125,150,200,250,300,350,400,450,500,600,700,800,900,950,1000] as const;
export function libraryProgress(words:number,record:number){
 const current=Number.isSafeInteger(words)&&words>=0?words:0;
 const peak=Math.max(current,Number.isSafeInteger(record)?record:0);
 const start=milestones[milestones.length-1];
 const extra=Math.max(0,Math.floor((peak-start)/50));
 const books=milestones.filter(target=>target<=peak).length+extra;
 const next=milestones[books]??start+(extra+1)*50;
 const shelves=Math.max(1,Math.ceil(books/milestones.length));
 return {current,peak,books,next,shelves,remaining:next-current,
  onShelf:(shelf:number)=>Math.min(milestones.length,Math.max(0,books-(shelf-1)*milestones.length))};
}
export function wordCount(n:number,en:boolean){
 const value=n.toLocaleString(en?'en-US':'ru-RU');
 const last=n%10,teens=n%100>=11&&n%100<=14;
 const unit=en?n===1?'word':'words':teens?'слов':last===1?'слово':last>=2&&last<=4?'слова':'слов';
 return value+' '+unit;
}

type RoomStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
// Keep a failed write only for this launcher. A restored or cleared profile
// must never be repopulated from a previous module-level record.
export function trackLibrary(storage:Pick<RoomStorage,'getItem'|'setItem'>){
 let pending=0;
 return (words:number)=>{
  let previous=0;
  try{previous=readRecord(storage.getItem(recordKey));}catch{/* Storage blocked. */}
  const library=libraryProgress(words,Math.max(previous,pending));
  pending=0;
  if(library.peak>previous){
   try{storage.setItem(recordKey,String(library.peak));}
   catch{pending=library.peak;}
  }
  return library;
 };
}

// Appearance and the wood colour selected in My progress are one change.
export function saveDesign(storage:RoomStorage,design:Design,scene:number){
 const old=storage.getItem(designKey),next=JSON.stringify(design);
 const wood=storage.getItem(woodKey);
 if(old!==next)storage.setItem(designKey,next);
 try{if(wood!==String(scene))storage.setItem(woodKey,String(scene));}
 catch(error){
  if(old===null)storage.removeItem(designKey);
  else if(old!==next)storage.setItem(designKey,old);
  throw error;
 }
}
