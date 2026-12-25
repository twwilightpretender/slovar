import {button,el} from './study-elements';
import {type CatGame,featherPoint,swing,fireflyVisit} from './cat-play-model';
import art from './cat-play.svg?raw';
import styles from './cat-play.css?inline';

type Localize=(ru:string,en:string)=>string;
export function playtime(view:HTMLElement,menu:HTMLDialogElement,say:Localize,complete:(kind:CatGame)=>void){
 const studio=button('',()=>{
  menu.close();
  window.dispatchEvent(new Event('platinum-open-studio'));
 });
 studio.id='pd-cat-studio';
 const tutor=button('',()=>{
  menu.close();
  window.dispatchEvent(new Event('platinum-open-tutor'));
 });
 tutor.id='pd-cat-tutor';
 const play=button('',()=>start('feather')),groom=button('',()=>start('brush'));
 play.dataset.command='feather';groom.dataset.command='brush';
 for(const b of [play,groom,studio,tutor])b.setAttribute('aria-haspopup','dialog');
 const tools=el('section','','cp-tools');
 tools.append(studio,tutor,play,groom,el('style',styles));
 const panel=el('dialog'),head=el('header'),title=el('h2'),score=el('b');
 panel.id='pd-cat-play';title.id='cp-title';
 panel.setAttribute('aria-labelledby',title.id);
 const close=button('×',()=>panel.close(),'cp-close');
 head.append(title,score,close);
 const stage=el('button','','cp-stage');
 stage.type='button';
 stage.innerHTML=art;
 const get=(key:string)=>stage.querySelector<SVGElement>('.cp-'+key)!;
 const feather=get('feather'),cord=get('cord'),brush=get('brush');
 const hint=el('p','','cp-hint'),feedback=el('p','','cp-feedback');
 feedback.setAttribute('role','status');
 hint.id='cp-hint';panel.setAttribute('aria-describedby',hint.id);
 const turn=button('',attempt,'cp-turn');
 turn.autofocus=true;
 const slow=button('',()=>{
  manual=!manual;beginTurn();
  (manual?slider:turn).focus();
 },'cp-slow');
 const footer=el('footer');
 footer.append(turn,slow);
 const slider=el('input');slider.type='range';slider.min='-10';slider.max='10';
 slider.oninput=()=>{if(!locked&&manual)draw(Number(slider.value)/10);};
 panel.append(head,stage,hint,slider,footer,feedback);
 document.body.append(panel);

 let kind:CatGame='feather',tally=0,enabled=false,manual=false,locked=false;
 let frame=0,timer=0,started=0,ready=false,drag:number|undefined;
 let previousX=0,previousY=0;
 function stop(){
  cancelAnimationFrame(frame);clearTimeout(timer);
  drag=undefined;
 }
 function draw(position:number){
  const {x,y,ready:inside}=featherPoint(position);
  // RAF often lands on the same pixel, especially near the ends of the arc.
  if(x===previousX&&y===previousY&&panel.dataset.range)return;
  previousX=x;previousY=y;
  feather.setAttribute('transform','translate('+x+' '+y+')');
  cord.setAttribute('d','M94 0L'+x+' '+(y-7));
  panel.style.setProperty('--cp-focus',Math.round((x-77)/16)+'px');
  panel.style.setProperty('--cp-lift',(y<34?-3:-2)+'px');
  const range=inside?'in':x<94?'left':'right';
  if(panel.dataset.range===range)return;
  ready=inside;
  panel.dataset.range=range;
  if(manual){
   const label=inside?say('В рамке','In the frame'):x<94?say('Сдвинь вправо','Move right'):say('Сдвинь влево','Move left');
   slider.setAttribute('aria-valuetext',label);feedback.textContent=label;
  }
 }
 function animate(now:number){
  if(!panel.open||locked||manual||kind!=='feather')return;
  draw(swing(now-started,tally));
  frame=requestAnimationFrame(animate);
 }
 function controls(){
  const done=tally===3;
  slow.hidden=kind==='brush'||!enabled||done;
  slow.setAttribute('aria-pressed',String(manual));
  slow.textContent=say('Без спешки','Untimed');
  slider.hidden=kind==='brush'||!manual||done;
  score.textContent=tally+' / 3';
  const action=kind==='brush'?say('Провести щёткой','Brush the cat'):say('Лови!','Catch!');
  turn.textContent=done?say('Ещё раз','Play again'):action;
  stage.setAttribute('aria-label',turn.textContent);
  hint.textContent=done?say('Кот довольно мурчит.','The cat is purring happily.'):
   kind==='brush'?say('Проведи щёткой по спинке три раза. Можно и просто нажать кнопку.','Brush the cat’s back three times. You can also use the button.'):
   manual?say('Ползунком подведи перо в рамку и нажми «Лови!».','Slide the feather into the frame and press Catch!'):
    say('Нажми «Лови!» или коснись картинки, когда перо в рамке. Поймай трижды.','Press Catch! or tap the picture when the feather is in the frame. Catch it three times.');
 }
 function beginTurn(){
  stop();
  locked=slow.disabled=slider.disabled=false;
  delete panel.dataset.reaction;delete panel.dataset.range;
  controls();
  if(kind==='brush'){
   placeBrush(tally%2?51:65);
  }else if(manual){
   slider.value=tally%2?'-10':'10';draw(Number(slider.value)/10);
  }else{
   started=performance.now();draw(1);frame=requestAnimationFrame(animate);
  }
 }
 function attempt(){
  if(!panel.open||locked||drag!==undefined)return;
  if(tally===3){start(kind);return;}
  const hit=kind==='brush'||ready;
  stop();locked=slow.disabled=slider.disabled=true;
  panel.dataset.reaction=hit?'hit':'miss';
  if(hit){
   tally++;
   if(kind==='brush')placeBrush(tally%2?51:65);
   else draw(0);
  }
  score.textContent=tally+' / 3';
  feedback.textContent=!hit?say('Почти! Попробуй ещё.','Almost! Try again.'):
   kind==='brush'?say('Мур-р-р… ','Purr… ')+score.textContent:say('Поймал! ','Caught! ')+score.textContent;
  timer=window.setTimeout(()=>{
   if(tally<3){beginTurn();return;}
   locked=false;panel.dataset.reaction='done';
   controls();turn.focus();
   feedback.textContent=kind==='brush'?say('Шёрстка блестит!','A shiny coat!'):say('Три пера пойманы!','Three feathers caught!');
  },enabled?550:180);
  if(tally===3)complete(kind);
 }
 function placeBrush(x:number){
  brush.setAttribute('transform','translate('+Math.round(x)+' 34)');
 }
 stage.onclick=e=>{
  // A brush gesture is scored on release, including a release off the stage.
  // Keyboard activation and the explicit action button are equivalent.
  if(kind!=='brush'||!e.detail||tally===3&&!locked)attempt();
 };
 stage.onpointerdown=e=>{
  if(kind!=='brush'||locked||tally===3||!e.isPrimary||e.button!==0)return;
  const r=stage.getBoundingClientRect();
  const x=32+(e.clientX-r.left)*94/r.width,y=5+(e.clientY-r.top)*52/r.height;
  if(x<41||x>75||y<17||y>48)return;
  drag=e.pointerId;stage.setPointerCapture(drag);
  placeBrush(Math.max(51,Math.min(x,65)));
 };
 stage.onpointermove=e=>{
  if(drag!==e.pointerId)return;
  const r=stage.getBoundingClientRect();
  placeBrush(Math.max(51,Math.min(32+(e.clientX-r.left)*94/r.width,65)));
 };
 stage.onpointerup=e=>{
  if(drag!==e.pointerId)return;
  drag=undefined;attempt();
 };
 stage.onlostpointercapture=()=>{drag=undefined;};
 stage.onpointercancel=()=>{drag=undefined;placeBrush(tally%2?51:65);};

 function start(game:CatGame){
  menu.close();
  kind=game;tally=0;manual=!enabled;
  panel.dataset.game=kind;
  panel.lang=menu.lang;
  title.textContent=game==='brush'?groom.textContent:play.textContent;
  close.setAttribute('aria-label',say('Закрыть','Close'));
  slider.setAttribute('aria-label',say('Положение пера','Feather position'));
  feedback.textContent='';
  // Reuse the dressed cat without duplicating any scene IDs or clip paths.
  get('cat').replaceChildren(view.querySelector('.pd-rest')!.cloneNode(true));
  get('paw').replaceChildren(view.querySelector('.pd-high-five')!.cloneNode(true));
  beginTurn();
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
  (slider.hidden?turn:slider).focus({preventScroll:true});
 }
 view.querySelector('svg')!.insertAdjacentHTML('beforeend',`<g class="cp-firefly">
  <path fill="#fff65c" opacity=".27" d="M92 26h6v2h2v6h-2v2h-6v-2h-2v-6h2z"/>
  <path fill="#361e31" d="M93 29h4v5h-4z"/>
  <path fill="#ffff84" d="M94 31h2v2h-2z"/>
  <path fill="#f3fbd5" d="M91 28h3v2h-3zm5 0h3v2h-3z"/>
 </g>`);
 panel.addEventListener('close',()=>{if(!panel.open)stop();});
 return {tools,panel,dispose(){stop();panel.remove();},
  visit:(recent:readonly string[])=>fireflyVisit(view.dataset.phase,view.hasAttribute('data-storm'),recent),
  update(){
   play.textContent=say('Поймай перо','Catch the feather');
   groom.textContent=say('Причесать кота','Groom the cat');
   tutor.textContent=say('Позаниматься','Study together');
   studio.textContent=say('Окрас и комната','Coat and room');
  },
  motion(active:boolean){
   if(active===enabled)return;
   enabled=active;
   panel.toggleAttribute('data-motion',active);
   if(panel.open){
    if(!active)manual=true;
    if(!locked&&tally<3)beginTurn();else controls();
   }
  },
 };
}
