import {button,el} from './study-elements';
import {say} from './study-shelf';
import './study-listening.css';

export interface Listening {enabled:boolean;language:string;rate:number;translate:boolean}

export function listeningOptions():Listening|undefined{
 if(import.meta.env?.MODE==='desktop'&&window.platinumDesktop?.speak){
  return {enabled:false,language:'',rate:0,translate:false};
 }
}

// The reader and the cards share the same native voice. Only cancel requests
// started here, and ignore results from previous cards or an earlier replay.
let active:symbol|undefined;
export function stopCardVoice(){
 if(!active)return;
 active=undefined;
 void window.platinumDesktop?.silence().catch(()=>{});
}
const languages=['en','ru','fr','de','it','es','pt','el','nl','pl'];
export async function playCard(text:string,language:string,rate:number){
 stopCardVoice();
 if(!languages.includes(language))return 'voice';
 const token=active=Symbol();
 const result=await window.platinumDesktop?.speak({text,language,rate}).catch(()=>'unavailable');
 if(token!==active)return 'stopped';
 active=undefined;
 return result;
}

export function listeningControls(settings:Listening,text:string,code:string,canTranslate:boolean,onTask:()=>void){
 const bar=el('div','','pd-hearing');
 const status=el('small');status.setAttribute('role','status');
 const task=el('select','','pd-hearing-task');
 task.setAttribute('aria-label',say('Задание','Task'));
 task.add(new Option(say('Диктант','Dictation'),'write'));
 if(canTranslate){
  task.add(new Option(say('Значение','Meaning'),'translate'));
  if(settings.translate)task.value='translate';
  task.onchange=()=>{settings.translate=task.value==='translate';onTask();};
 }else task.disabled=true;
 const lang=el('select','','pd-hearing-language');
 lang.setAttribute('aria-label',say('Язык озвучки','Voice language'));
 lang.add(new Option(say('Авто','Auto')+(code?' · '+code.toUpperCase():''),''));
 const names=new Intl.DisplayNames(say('ru','en'),{type:'language'});
 for(const key of languages){
  const name=names.of(key)??key;
  lang.add(new Option(name[0].toUpperCase()+name.slice(1),key));
 }
 lang.value=settings.language;
 lang.onchange=()=>{settings.language=lang.value;play();};
 const rate=el('select','','pd-hearing-rate');
 rate.setAttribute('aria-label',say('Темп речи','Speech rate'));
 rate.add(new Option(say('Медленно','Slow'),'-2'));
 rate.add(new Option(say('Обычно','Normal'),'0'));
 rate.add(new Option(say('Быстро','Fast'),'2'));
 rate.value=String(settings.rate);
 rate.onchange=()=>{settings.rate=Number(rate.value);play();};
 const replay=button(say('▷ Повторить','▷ Replay'),play,'pd-hearing-replay');
 replay.setAttribute('aria-keyshortcuts','Control+Enter Meta+Enter');
 replay.title='Ctrl / ⌘ + Enter';
 const stop=button('■',()=>{stopCardVoice();idle();status.textContent=say('Остановлено','Stopped');},'pd-hearing-stop');
 stop.title=say('Остановить','Stop');stop.setAttribute('aria-label',stop.title);
 const wave=el('span','','pd-hearing-wave');
 wave.setAttribute('aria-hidden','true');
 for(const [i,n] of [1,3,7,5,3,9,13,7,5,11,7,3,5,3,1].entries()){
  const line=el('i');line.style.height=n*4+'px';line.style.animationDelay=-i*.19+'s';wave.append(line);
 }
 let attempt=0;
 function idle(){
  attempt++;
  delete wave.dataset.playing;
  stop.disabled=true;
 }
 async function play(){
  const id=++attempt;
  status.textContent=say('Слушай…','Listening…');
  stop.disabled=false;
  wave.dataset.playing='';
  const result=await playCard(text,settings.language||code,settings.rate);
  if(id!==attempt||!bar.isConnected)return;
  idle();
  status.textContent=result==='ok'?say('Повторить · Ctrl или ⌘ + Enter','Replay · Ctrl or ⌘ + Enter'):
   result==='stopped'?say('Остановлено','Stopped'):
   result==='invalid'?say('Не удалось прочитать фразу. Выбери «С текстом».','Cannot read the phrase. Choose “With text”.'):
   say('Нет доступного голоса. Выбери другой язык, установи голос в системе или нажми «С текстом».',
       'Voice unavailable. Choose a language, install a system voice or select “With text”.');
 }
 bar.append(task,lang,rate,replay,stop,status);
 queueMicrotask(()=>{if(bar.closest('dialog[open]'))void play();});
 return {bar,wave,play,task,translate:()=>task.value==='translate'};
}
