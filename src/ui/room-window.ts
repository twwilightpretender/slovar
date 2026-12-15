export type WindowMode='auto'|'day'|'evening';

const moscowClock=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Europe/Moscow',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23',
});
const clamp=(value:number)=>Math.max(0,Math.min(1,value));
const radians=Math.PI/180;

// Approximate apparent sunrise and sunset for Moscow. The solar altitude
// accounts for refraction and the radius of the visible solar disk.
function solarTimes(dayOfYear:number){
 const angle=2*Math.PI*(dayOfYear-1)/365;
 const equation=229.18*(.000075+.001868*Math.cos(angle)-.032077*Math.sin(angle)-.014615*Math.cos(2*angle)-.040849*Math.sin(2*angle));
 const declination=.006918-.399912*Math.cos(angle)+.070257*Math.sin(angle)-.006758*Math.cos(2*angle)
  +.000907*Math.sin(2*angle)-.002697*Math.cos(3*angle)+.00148*Math.sin(3*angle);
 const latitude=55.7558*radians,longitude=37.6176,utcOffset=180;
 const hourAngle=Math.acos((Math.cos(90.833*radians)-Math.sin(latitude)*Math.sin(declination))/(Math.cos(latitude)*Math.cos(declination)));
 const noon=720-4*longitude-equation+utcOffset;
 const halfDay=4*hourAngle/radians;
 return {sunrise:noon-halfDay,sunset:noon+halfDay};
}

const palette={
 sky:['#8cbae7','#67538e','#263653'],
 haze:['#b8dcee','#a97599','#3f5073'],
 horizon:['#efdcb8','#f4ac89','#676386'],
 cloud:['#fff0d6','#f9c2a3','#9599ba'],
 peaks:['#738fb2','#a66e88','#536482'],
 slopes:['#506e91','#775677','#394760'],
 hills:['#768b9b','#765472','#333a55'],
 city:['#585875','#523850','#272841'],
 roof:['#797793','#976473','#55516b'],
 water:['#8bafc7','#a3748a','#485b7a'],
} as const;

function mix(from:string,to:string,amount:number){
 const a=Number.parseInt(from.slice(1),16),b=Number.parseInt(to.slice(1),16);
 const channels=[16,8,0].map(shift=>{
  const start=(a>>shift)&255,end=(b>>shift)&255;
  return Math.round(start+(end-start)*amount);
 });
 return 'rgb('+channels.join(',')+')';
}

export function moscowWindow(date:Date,mode:WindowMode){
 const parts=Object.fromEntries(moscowClock.formatToParts(date).map(({type,value})=>[type,Number(value)]));
 const {year,month,day,hour,minute}=parts;
 const dayOfYear=(Date.UTC(year,month-1,day)-Date.UTC(year,0,1))/86_400_000+1;
 const {sunrise,sunset}=solarTimes(dayOfYear);
 const minutes=hour*60+minute;
 // Blend through a third palette around sunrise and sunset. A clear winter
 // afternoon begins to turn rosy shortly before the sun reaches the horizon.
 const darkness=mode==='day'?0:mode==='evening'?1.16:
  clamp((sunrise+33-minutes)/36)+clamp((sunrise-3-minutes)/49)+
  clamp((minutes-sunset+33)/36)+clamp((minutes-sunset-3)/49);
 const phase=darkness===0?'day':darkness===2?'night':minutes<720&&mode==='auto'?'dawn':'dusk';
 const season=month<=2||month===12?'winter':month<=5?'spring':month<=8?'summer':'autumn';
 // Stable within a Moscow day so reopening the room never rerolls the weather.
 const weatherDay=(dayOfYear*43+year*19)%11;
 const weather=season==='winter'&&weatherDay<5?'snow':season==='autumn'&&weatherDay<4?'rain':'clear';
 const colors=Object.entries(palette).map(([name,[daylight,twilight,night]])=>[
  '--pd-window-'+name,darkness<1?mix(daylight,twilight,darkness):mix(twilight,night,darkness-1),
 ] as const);
 return {
  phase,season,weather,colors,
  lamps:clamp((darkness-.16)/.68),
  stars:clamp((darkness-.65)/.95),
  clouds:1-.73*clamp((darkness-.45)/1.55),
  frost:season==='winter'?1:season==='spring'?clamp((4.8-month+(15-day)/30)/2):0,
 };
}
