export type Mood='sleepy'|'curious'|'playful'|'content';
export type Habit='stretch'|'yawn'|'wash'|'roll'|'watch'|'arch'|'walk'|'bird'|'storm'|'twitch'|'blink'|'dream'|'yarn'|'catch';
export type CatAction=Habit|'scratch'|'feed'|'play'|'tail'|'welcome'|'treasure'|'magic';

export const actionSeconds:Record<CatAction,number>={
 dream:6.5,yarn:4.7,catch:4.2,treasure:4,magic:4.8,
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
