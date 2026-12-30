import {tr} from './locale';
import {preferenceGet,saveIndexHeight} from '../private/profile-storage';
// Navigation is derived from the current real result DOM, never from the full catalogue.
export function installSourceIndex(aside:HTMLElement,out:HTMLElement,search:HTMLElement,lang:()=>0|1,onJump:(card:HTMLElement)=>void){
 const section=document.createElement('section');section.className='pd-source-index';section.hidden=true;
 const title=document.createElement('div');title.className='pd-index-title';
 const list=document.createElement('div');list.className='pd-index-list';list.setAttribute('role','group');
 const resize=document.createElement('div');resize.className='pd-index-resize';resize.tabIndex=0;resize.setAttribute('role','separator');resize.setAttribute('aria-orientation','horizontal');resize.setAttribute('aria-label',tr('Высота индекса словарей'));
 const key='pd-index-height';let height=0,dragY=0,dragH=0;
 try{height=Number(preferenceGet(key)||0);}catch{/* Optional preference unavailable. */}
 const persist=(v:string)=>{try{saveIndexHeight(v);}catch{/* Keep the current session's height. */}};
 const setHeight=(h:number,save=false)=>{height=Math.round(Math.max(100,Math.min(4000,innerHeight-100,h)));section.dataset.pdSized='1';section.style.setProperty('--pd-index-height',height+'px');resize.setAttribute('aria-valuenow',String(height));if(save)persist(String(height));};
 if(height>=100)setHeight(height);
 resize.onpointerdown=e=>{if(e.button!==0)return;dragY=e.clientY;dragH=section.getBoundingClientRect().height;resize.setPointerCapture(e.pointerId);e.preventDefault();};
 resize.onpointermove=e=>{if(resize.hasPointerCapture(e.pointerId))setHeight(dragH+dragY-e.clientY);};
 resize.onpointerup=e=>{if(resize.hasPointerCapture(e.pointerId)){resize.releasePointerCapture(e.pointerId);setHeight(height||section.clientHeight,true);}};
 const reset=()=>{height=0;delete section.dataset.pdSized;section.style.removeProperty('--pd-index-height');resize.removeAttribute('aria-valuenow');persist('0');};
 resize.ondblclick=reset;
 resize.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();setHeight(section.clientHeight+(e.key==='ArrowUp'?30:-30),true);}else if(e.key==='Home')reset();};
 const expand=document.createElement('button');expand.type='button';expand.className='pd-index-expand';expand.textContent='↕';expand.title=tr('Расширить список');expand.setAttribute('aria-label',tr('Расширить или свернуть список'));
 expand.onclick=()=>{section.classList.toggle('pd-index-expanded');expand.setAttribute('aria-expanded',String(section.classList.contains('pd-index-expanded')));};
 const head=document.createElement('div');head.className='pd-index-head';head.append(title,expand);
 section.append(resize,head,list);
 const compact=document.createElement('div');compact.className='pd-compact-index';compact.hidden=true;
 const button=(label:string)=>Object.assign(document.createElement('button'),{type:'button',textContent:label});
 const prev=button('‹'),next=button('›');prev.className=next.className='pd-index-step';
 const drop=document.createElement('details');drop.className='pd-index-drop';
 const summary=document.createElement('summary');const current=document.createElement('span');current.className='pd-index-current';
 const position=document.createElement('span');position.className='pd-index-position';position.setAttribute('aria-hidden','true');
 const chevron=document.createElement('span');chevron.textContent='⌄';chevron.setAttribute('aria-hidden','true');
 summary.append(current,position,chevron);const choices=document.createElement('div');choices.className='pd-index-choices';drop.append(summary,choices);compact.append(prev,drop,next);search.append(compact);
 aside.insertBefore(section,aside.querySelector('#dictlist'));
 let cards:HTMLElement[]=[],selected=-1,frame=0;
 const setText=()=>{title.textContent=lang()?'Found in dictionaries':'Найдено в словарях';list.setAttribute('aria-label',title.textContent);choices.setAttribute('aria-label',title.textContent);summary.title=lang()?'Jump to dictionary article':'Перейти к статье словаря';prev.setAttribute('aria-label',lang()?'Previous dictionary':'Предыдущий словарь');next.setAttribute('aria-label',lang()?'Next dictionary':'Следующий словарь');};
 const name=(card:HTMLElement)=>card.querySelector('header b')?.textContent?.trim()||'';
 const cover=(card:HTMLElement)=>{const img=card.querySelector<HTMLImageElement>('header img.pd-cover');if(!img)return;const copy=img.cloneNode(false) as HTMLImageElement;copy.alt='';return copy;};
 function mark(i:number){
  if(i<0||i>=cards.length)return;selected=i;
  // The position in the result list is not the dictionary's catalogue index.
  out.dataset.pdCurrentDict=cards[i].querySelector<HTMLElement>('.body[data-dict]')!.dataset.dict;
  for(const node of [list,choices])Array.from(node.children).forEach((b,j)=>{if(j===i)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current');});
  current.textContent=name(cards[i]);position.textContent=(i+1)+'/'+cards.length;summary.setAttribute('aria-label',(lang()?'Jump to dictionary article: ':'Перейти к статье словаря: ')+current.textContent+' ('+(i+1)+'/'+cards.length+')');summary.querySelector('img')?.remove();const img=cover(cards[i]);if(img)summary.prepend(img);
  prev.disabled=i===0;next.disabled=i===cards.length-1;
  const item=list.children[i] as HTMLElement|undefined;if(item&&list.clientHeight){const top=item.offsetTop-list.offsetTop; // use rectangles to avoid scrolling the page
   const ir=item.getBoundingClientRect(),lr=list.getBoundingClientRect();if(ir.top<lr.top)list.scrollTop-=lr.top-ir.top;else if(ir.bottom>lr.bottom)list.scrollTop+=ir.bottom-lr.bottom;void top;}
 }
 const offset=()=>Math.max(0,search.getBoundingClientRect().bottom)+18;
 drop.addEventListener('toggle',()=>{drop.style.setProperty('--pd-index-top',Math.round(drop.getBoundingClientRect().bottom+4)+'px');});
 function jump(i:number){const card=cards[i];if(!card||!card.isConnected)return;drop.open=false;card.classList.remove('closed');mark(i);onJump(card);schedule();}
 function row(card:HTMLElement,i:number){const b=button('');b.className='pd-index-item';b.dataset.pdSource=String(i);const img=cover(card);if(img)b.append(img);const label=document.createElement('span');label.textContent=name(card);b.append(label);b.onclick=()=>jump(i);return b;}
 function track(){
  frame=0;if(!cards.length||out.hidden)return;
  const tail=Math.max(0,Math.ceil(innerHeight-offset()-cards.at(-1)!.getBoundingClientRect().height));out.style.setProperty('--pd-tail',tail+'px');
  const line=offset()+24;let i=0;
  for(let n=0;n<cards.length;n++){if(cards[n].getBoundingClientRect().top<=line)i=n;else break;}
  // At document bottom select last only if it is actually on screen.
  if(scrollY>0&&scrollY+innerHeight>=document.documentElement.scrollHeight-3&&cards.at(-1)!.getBoundingClientRect().top<=line+12)i=cards.length-1;
  if(i!==selected)mark(i);
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(track);}
 function rebuild(){
  const nextCards=Array.from(out.querySelectorAll<HTMLElement>('.result > .card')).filter(c=>c.querySelector('header b')&&c.querySelector('.body[data-dict]'));
  const visible=!out.hidden&&nextCards.length>0;
  section.hidden=compact.hidden=!visible;
  if(!visible){delete out.dataset.pdCurrentDict;section.classList.remove('pd-index-expanded');expand.setAttribute('aria-expanded','false');out.style.removeProperty('--pd-tail');cards=[];selected=-1;list.replaceChildren();choices.replaceChildren();drop.open=false;return;}
  if(nextCards.length===cards.length&&nextCards.every((c,i)=>c===cards[i])&&nextCards.every((c,i)=>list.children[i]?.textContent===name(c))){schedule();return;}
  cards=nextCards;selected=-1;drop.open=false;list.replaceChildren(...cards.map(row));choices.replaceChildren(...cards.map(row));mark(0);schedule();
 }
 prev.onclick=()=>jump(selected-1);next.onclick=()=>jump(selected+1);
 document.addEventListener('pointerdown',e=>{if(drop.open&&!drop.contains(e.target as Node))drop.open=false;});
 drop.addEventListener('keydown',e=>{if(e.key==='Escape'){drop.open=false;summary.focus();e.stopPropagation();}});
 new MutationObserver(rebuild).observe(out,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
 addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule);new ResizeObserver(schedule).observe(search);new ResizeObserver(schedule).observe(out);
 setText();rebuild();return {refreshLanguage:setText};
}
