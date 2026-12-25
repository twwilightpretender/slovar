import type {CatAction,Mood} from './cat-behavior';

export const toys=['play','yarn','catch'] as const;
export const habits=['stretch','wash','walk','watch','roll','arch','dream','yawn'] as const;
export type Toy=typeof toys[number];
type Habit=typeof habits[number];
export type CatLife={toys:Toy[];habits:Habit[];pinned:Toy|'';festive:boolean};
const limit=8;
function has<T extends string>(keys:readonly T[],value:unknown):value is T{
 return keys.some(k=>k===value);
}
function recent<T extends string>(keys:readonly T[],values:unknown):T[]{
 return Array.isArray(values)?values.slice(0,limit).filter(v=>has(keys,v)):[];
}

export function readLife(raw:string|null):CatLife{
 try{
  const v=JSON.parse(raw??'null');
  if(v)return {toys:recent(toys,v.toys),habits:recent(habits,v.habits),
   pinned:has(toys,v.pinned)?v.pinned:'',festive:v.festive!==false};
 }catch{/* Leave the name and friendship intact if preferences are damaged. */}
 return {toys:[],habits:[],pinned:'',festive:true};
}

// Only deliberate choices count. A favourite can change over time, without
// a permanent activity log, and automatic actions never reinforce themselves.
export function learn(state:CatLife,action:CatAction):CatLife{
 if(has(toys,action))return {...state,toys:[action,...state.toys].slice(0,limit)};
 if(has(habits,action))return {...state,habits:[action,...state.habits].slice(0,limit)};
 return state;
}
export function favourite<T extends string>(history:T[]):T|undefined{
 let best:T|undefined,count=1;
 for(const entry of new Set(history)){
  const score=history.filter(v=>v===entry).length;
  if(score>count){count=score;best=entry;}
 }
 return best;
}
export function personalAction(state:CatLife,mood:Mood,last:readonly CatAction[],chance=Math.random()){
 const toy=state.pinned||favourite(state.toys);
 const habit=favourite(state.habits);
 const toyChance=mood==='sleepy'?0:mood==='playful' ? .24 : .10;
 const choice=chance<toyChance?toy:chance<toyChance+.16?habit:undefined;
 if(!choice||last.includes(choice)||mood==='sleepy'&&['walk','arch','roll'].includes(choice))return;
 return choice;
}

export function holiday(month:number,day:number){
 if(month===12&&day>=20||month===1&&day<=10)return 'winter';
 if(month===2&&day===14)return 'heart';
 if(month===4&&day===23)return 'book';
 if(month===8&&day===8||month===3&&day===1)return 'cat';
 if(month===10&&day>=29)return 'pumpkin';
 return '';
}
export function secretScene(action:CatAction,lit:boolean,idle:boolean,chance=Math.random()){
 if(lit&&!idle)return action==='scratch'?'stars':action==='feed'?'fish':undefined;
 if(idle&&chance<.045)return action==='watch'?'stars':action==='stretch'?'fish':undefined;
}
