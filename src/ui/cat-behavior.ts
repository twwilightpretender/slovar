export type Mood='sleepy'|'curious'|'playful'|'content';
export type Habit='stretch'|'yawn'|'wash'|'roll'|'watch'|'arch'|'walk'|'bird'|'storm'|'twitch'|'blink'|'dream'|'yarn'|'catch';
export type CatAction=Habit|'firefly'|'scratch'|'feed'|'play'|'tail'|'welcome'|'treasure'|'magic'|'comet'|'letter'|'knead';

export const actionSeconds:Record<CatAction,number>={
 firefly:6.4,letter:5.7,comet:4.7,knead:3.8,dream:6.5,yarn:4.7,catch:4.2,treasure:4,magic:4.8,
 stretch:3.4,yawn:2.5,wash:4.7,roll:6.5,watch:5,arch:3,walk:12,
 bird:5.6,storm:3.2,twitch:1.3,blink:2,scratch:2,feed:4.2,play:3.4,tail:1.4,welcome:2.7,
};

export function nextMood(night:boolean):Mood{
 const draw=Math.random();
 if(draw<(night ? .66 : .22))return 'sleepy';
 return draw<(night ? .83 : .54)?'curious':'playful';
}

export function restSeconds(mood:Mood,first=false){
 if(first)return 4+Math.random()*9;
 const quiet=mood==='sleepy';
 if(Math.random()<(quiet ? .32 : .08))return 90+Math.random()*300;
 return (quiet?26:9)+Math.random()*(quiet?72:31);
}

// Only the last two activities and the present scene influence the next choice.
// A bird and a thunderstorm are events in the window, not periodic alarms.
export function nextHabit(mood:Mood,snow:boolean,storm:boolean,recent:readonly CatAction[]):Habit{
 const sleepy=mood==='sleepy',playful=mood==='playful',curious=mood==='curious';
 const weights:Record<Habit,number>={
  dream:sleepy?23:4,yarn:playful?19:sleepy?2:8,catch:curious?16:playful?12:3,
  stretch:sleepy?19:14,yawn:sleepy?21:6,wash:mood==='content'?24:11,roll:playful?13:7,
  watch:(snow?13:5)+(curious?12:0),arch:sleepy?3:9,walk:sleepy?2:playful?21:11,
  bird:storm?0:1,storm:storm?15:0,twitch:9,blink:8,
 };
 for(const action of recent)if(Object.hasOwn(weights,action))weights[action as Habit]=0;
 let draw=Math.random()*Object.values(weights).reduce((a,b)=>a+b,0);
 for(const key of Object.keys(weights) as Habit[]){
  draw-=weights[key];
  if(draw<0)return key;
 }
 return 'stretch';
}

// Keep only the total and today's three flags. Repeated clicks are welcome,
// but friendship grows through different gestures across several days.
export interface Friendship{points:number;day:string;gestures:number}
export function readFriendship(raw:string|null):Friendship{
 try{
  const v=JSON.parse(raw??'null');
  if(v&&Number.isInteger(v.points)&&v.points>=0&&v.points<=10
   &&Number.isInteger(v.gestures)&&v.gestures>=0&&v.gestures<=7
   &&typeof v.day==='string'&&/^\d{4}-\d\d-\d\d$/.test(v.day)
   &&Number.isFinite(Date.parse(v.day))&&new Date(v.day).toISOString().slice(0,10)===v.day)
   return {points:v.points,day:v.day,gestures:v.gestures};
 }catch{/* No usable state. */}
 return {points:0,day:'',gestures:0};
}
export function trustLevel(points:number){return points>=10?3:points>=4?2:points?1:0;}
export function befriend(old:Friendship,act:CatAction|'pet',today:string){
 const flag=act==='pet'||act==='scratch'?1:act==='feed'?2:['play','yarn','catch'].includes(act)?4:0;
 if(!flag||old.points===10||today<old.day)return old;
 const gestures=old.day===today?old.gestures:0;
 if(gestures&flag)return old;
 return {points:old.points+1,day:today,gestures:gestures|flag};
}
export function surprise(night:boolean,level:number,recent:readonly CatAction[],chance=Math.random()):CatAction|undefined{
 if(recent.some(action=>action==='letter'||action==='comet'||action==='knead'))return;
 if(chance<.013+level*.006)return night?'comet':'letter';
 if(level>=2&&chance<level*.04)return 'knead';
}
