import {actionSeconds,nextHabit,nextMood,restSeconds,type Mood,type CatAction} from './cat-behavior';
import {walkCat} from './room-walk';
import {readerStorage} from './reader-storage';
import scenes from './cat-scenes.svg?raw';
import './room-cat.css';
import './cat-scenes.css';

const nameKey='pd-cat-name';
const cleanName=(text:string)=>text.trim().replace(/\s+/gu,' ').slice(0,24);
const button=(className:string)=>{
 const b=document.createElement('button');
 b.type='button';b.className=className;return b;
};

function catControls(view:HTMLElement,pet:HTMLButtonElement,run:(act:CatAction)=>void){
 let name='',english=false;
 try{name=cleanName(readerStorage.getItem(nameKey)??'');}catch{/* No local storage. */}
 const say=(ru:string,en:string)=>english?en:ru;
 const open=button('pd-cat-choice');
 open.innerHTML='<span class="pd-window-plaque"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" shape-rendering="crispEdges"><path d="M4 1h3v5H4zm5 0h3v5H9zM0 5h3v4H0zm13 0h3v4h-3zM6 7h4v2h2v2h2v3h-2v1H9v-1H7v1H4v-1H2v-3h2V9h2z"/></svg><span></span></span>';
 open.setAttribute('aria-haspopup','dialog');
 const toy=button('pd-play-book');
 const lamp=button('pd-play-lamp');
 lamp.onclick=()=>run('magic');
 view.append(open,toy,lamp);
 const panel=document.createElement('dialog');
 panel.id='pd-cat-dialog';
 panel.setAttribute('aria-labelledby','pd-cat-title');
 const head=document.createElement('header'),title=document.createElement('h2'),close=button('pd-cat-close');
 title.id='pd-cat-title';
 close.textContent='×';close.onclick=()=>panel.close();close.autofocus=true;
 head.append(title,close);
 const form=document.createElement('form'),input=document.createElement('input'),save=button('pd-cat-save');
 input.maxLength=24;input.autocomplete='off';save.type='submit';form.append(input,save);
 const controls=document.createElement('div'),hint=document.createElement('small');
 panel.append(head,form,controls,hint);
 document.body.append(panel);
 const actions=[
  ['scratch','Почесать за ушком','Scratch an ear'],['feed','Покормить','Feed'],
  ['play','Играть с закладкой','Play with a ribbon'],['stretch','Потянуться','Stretch'],
  ['yawn','Зевнуть','Yawn'],['roll','На спинку','Roll over'],
  ['wash','Умыться','Wash paws'],['watch','Смотреть в окно','Look outside'],
  ['arch','Выгнуть спинку','Arch back'],['walk','На прогулку','Go for a walk'],
  ['yarn','Катать клубок','Roll the yarn'],['dream','Видеть сон','Take a nap'],
  ['catch','Ловить у окна','Catch by the window'],
 ] as const;
 const commands=actions.map(([key])=>{
  const b=button('pd-cat-command');
  b.dataset.command=key;
  b.onclick=()=>{panel.close();run(key);};
  controls.append(b);
  return b;
 });
 function update(en:boolean){
  english=en;
  const label=name||say('Кот','Cat');
  open.querySelector('.pd-window-plaque span')!.textContent=label;
  open.title=name?label+' · '+say('Поиграть с котом','Play with the cat'):say('Поиграть с котом','Play with the cat');
  open.setAttribute('aria-label',open.title);
  lamp.title=say('Коснуться фонаря','Touch the lantern');lamp.setAttribute('aria-label',lamp.title);
  toy.title=say('Потянуть за закладку','Tug the bookmark');
  toy.setAttribute('aria-label',toy.title);
  pet.title=name?name+' · '+say('Погладить','Pet'):say('Погладить кота','Pet the cat');
  panel.lang=en?'en':'ru';
  title.textContent=name||say('Рыжий кот','Ginger cat');
  close.setAttribute('aria-label',say('Закрыть','Close'));
  input.placeholder=say('Имя кота','Cat’s name');input.setAttribute('aria-label',input.placeholder);
  save.textContent=say('Сохранить','Save');
  hint.textContent=say('Имя хранится на этом устройстве. Коснись ушка или хвоста. Потяни за закладку. У фонаря есть секрет.',
   'The name stays on this device. Touch an ear or the tail. Tug the bookmark. The lantern hides a secret.');
  actions.forEach(([,ru,en],i)=>{commands[i].textContent=say(ru,en);});
 }
 open.onclick=()=>{input.value=name;panel.showModal();};
 panel.onclick=e=>{if(e.target===panel){
  const r=panel.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();
 }};
 form.onsubmit=e=>{
  e.preventDefault();name=cleanName(input.value);
  try{
   if(name)readerStorage.setItem(nameKey,name);else readerStorage.removeItem(nameKey);
  }catch{/* The nickname can still be used until the tab closes. */}
  update(english);panel.close();run('welcome');
 };
 function motion(active:boolean){
  for(const b of controls.querySelectorAll<HTMLButtonElement>('[data-command=walk],[data-command=arch]')){
   b.disabled=!active;
   b.title=active?'':say('Для прогулок нужна анимация','Enable motion for walks');
  }
 }
 return {update,motion,panel,toy};
}

// Only the launcher has a wandering cat. The shelf keeps its original pet target.
export function launcherCat(view:HTMLElement,dialog:HTMLDialogElement,pet:HTMLButtonElement,
 clearPet:()=>void,purr:()=>void,signal:AbortSignal){
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 view.querySelector('svg')!.insertAdjacentHTML('beforeend',scenes);
 const controls=catControls(view,pet,run);
 const recent:CatAction[]=[];
 let mood:Mood='curious',moodUntil=0,active=false,enabled=false,welcome=false;
 let timer=0,glance=0,frame=0,taps=0,firstTap=0;
 let stopWalk:(()=>void)|undefined;
 let dragging:number|undefined;
 const night=()=>view.dataset.phase==='night';
 const available=()=>active&&dialog.open&&!document.hidden&&!controls.panel.open;
 function lookAway(){
  cancelAnimationFrame(frame);frame=0;
  clearTimeout(glance);
  delete view.dataset.gaze;
 }
 function reset(){
  clearTimeout(timer);
  stopWalk?.();stopWalk=undefined;
  lookAway();
  delete view.dataset.act;
  delete view.dataset.dream;
  delete view.dataset.dragging;
  dragging=undefined;
 }
 function rest(first=false){
  reset();
  if(!enabled||!available())return;
  if(performance.now()>=moodUntil){
   mood=nextMood(night());
   moodUntil=performance.now()+60000+Math.random()*180000;
  }
  timer=window.setTimeout(()=>{
   if(!available())return;
   run(nextHabit(mood,view.dataset.weather==='snow',view.hasAttribute('data-storm'),recent),false);
  },restSeconds(mood,first)*1000);
 }
 function run(act:CatAction,called=true){
  if(!available())return;
  reset();clearPet();taps=0;
  if(act==='dream')view.dataset.dream=['mouse','tome','fish'][Math.floor(Math.random()*3)];
  recent.unshift(act);recent.length=Math.min(2,recent.length);
  const duration=actionSeconds[act]*(.85+.36*Math.random());
  view.style.setProperty('--cat-duration',duration+'s');
  view.dataset.act=act;
  if(act==='walk'||act==='arch'){
   if(!enabled){rest();return;}
   stopWalk=walkCat(view,dialog,act==='arch',called,()=>rest());
   return;
  }
  if(['scratch','feed','welcome'].includes(act)){
   mood='content';moodUntil=performance.now()+75000;purr();
  }
  if(act==='dream'){mood='sleepy';moodUntil=performance.now()+60000;}
  if(['play','yarn','catch'].includes(act)){mood='playful';moodUntil=performance.now()+60000;}
  timer=window.setTimeout(()=>rest(),1000*(enabled?duration:1.55));
 }
 function sync(visible:boolean){
  const motion=dialog.dataset.motion==='on'&&!reduced.matches;
  // A library refresh may redraw the menu in the middle of a gesture.
  // Keep the stationary pet and its current timer on an unchanged screen.
  if(visible&&active&&enabled===motion&&!welcome&&!stopWalk&&(view.dataset.act||taps))return;
  active=visible;taps=0;
  enabled=motion;
  controls.motion(enabled);
  if(!active&&controls.panel.open)controls.panel.close();
  if(welcome&&available()){
   welcome=false;
   run('welcome');
  }else rest(true);
 }
 function touch(event:MouseEvent){
  if(!available())return true;
  const b=view.getBoundingClientRect();
  const x=(event.clientX-b.left)*168/b.width,y=(event.clientY-b.top)*72/b.height;
  if(event.detail&&x>=45&&x<63&&y>=38){run('tail');return true;}
  if(event.detail&&x>=65&&x<86&&y>=24&&y<=32){run('scratch');return true;}
  const now=performance.now();
  if(!taps||now-firstTap>1300){firstTap=now;taps=0;}
  if(++taps===3){run('treasure');return true;}
  mood='content';moodUntil=now+75000;
  rest();
  return false;
 }
 // Only look up while a pointer is close. Never run a tracking loop while idle.
 dialog.addEventListener('pointermove',e=>{
  if(frame||e.pointerType!=='mouse'||!enabled||!available()||view.dataset.act||view.dataset.pet)return;
  frame=requestAnimationFrame(()=>{
   frame=0;
   const box=view.getBoundingClientRect();
   const x=(e.clientX-box.x)*168/box.width-76,y=(e.clientY-box.y)*72/box.height-36;
   if(Math.hypot(x,y)>130){lookAway();return;}
   view.dataset.gaze='';
   view.style.setProperty('--look-x',Math.sign(Math.round(x/10))+'px');
   view.style.setProperty('--look-y',Math.sign(Math.round(y/10))+'px');
   clearTimeout(glance);glance=window.setTimeout(lookAway,1800);
  });
 },{signal});
 const {toy,panel}=controls;
 toy.onclick=e=>{if(!e.detail||!enabled)run('play');};
 toy.onpointerdown=e=>{
  if(!available()||!enabled||!e.isPrimary||e.button!==0)return;
  run('play');
  clearTimeout(timer);
  dragging=e.pointerId;
  toy.setPointerCapture(e.pointerId);
 };
 toy.onpointermove=e=>{
  if(dragging!==e.pointerId)return;
  const b=view.getBoundingClientRect();
  const x=(e.clientX-b.left)*168/b.width-94,y=(e.clientY-b.top)*72/b.height-42;
  view.dataset.dragging='';
  view.style.setProperty('--toy-x',Math.round(Math.max(-9,Math.min(14,x)))+'px');
  view.style.setProperty('--toy-y',Math.round(Math.max(-8,Math.min(7,y)))+'px');
 };
 function release(e:PointerEvent){
  if(dragging===e.pointerId)run('play');
 }
 toy.onpointerup=toy.onlostpointercapture=release;
 toy.onpointercancel=()=>rest();
 panel.addEventListener('focusin',()=>{reset();clearPet();},{signal});
 panel.addEventListener('close',()=>{if(!view.dataset.act)rest();},{signal});
 window.addEventListener('pd-session-complete',()=>{welcome=true;},{signal});
 const resetWalk=()=>{if(stopWalk)rest();};
 window.addEventListener('resize',resetWalk,{signal});
 dialog.addEventListener('scroll',resetWalk,{signal});
 signal.addEventListener('abort',()=>{reset();panel.remove();});
 return {update:controls.update,touch,sync};
}
