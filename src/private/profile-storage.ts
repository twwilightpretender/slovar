import {readStudy,updateStudy,ensureSameCard,StudyConflict,legacyCard} from '../core/study-storage';
export {isStudyStorageKey} from '../core/study-storage';
import {tr} from '../ui/locale';
import {privateRequest} from './request';
import {platinumPreferences,validPlatinumPreference,type PlatinumPreference} from '../core/platinum-preferences';
import {CARD_KEY,decodeCards,encodeCards,validCard,type Flashcard} from '../core/flashcards';
// Private account preferences are loaded before the UI initializes. No account data
// is written to browser storage; only public linguistic data packs use CacheStorage.
const privateMode=import.meta.env.MODE==='private-unified';
const plain=new Set(['theme','look','rank','unifont','unicolor','style','fs','pd-index-height','analytics-consent','service-counters']);
const pdKeys=new Set<string>(platinumPreferences);
const structured=new Set(['layout','dnames','dhidden','notdup','library-meta-v1','library-collections-v1','source-roles-v1','smart-librarian-v1']);
const members=new Set(['fav','off']);
const values=new Map<string,string>();
type Op={type:'cardPut';card:Flashcard}|{type:'cardDelete';id:string}|{type:'set';key:string;value:string}|{type:'members';key:string;add:string[];remove:string[]}|{type:'recent';word:string}|{type:'clearRecent'};
let identity='',enabled=false,pdPreferences=false,cardCapability=false,studyCapability=false,requestCounters=false,legacyAnalytics=false,queue:Op[]=[],running=false,timer:ReturnType<typeof setTimeout>|undefined;
let state=tr('Синхронизация пока недоступна.');
function report(text:string){state=text;const el=document.getElementById('private-sync-status');if(el)el.textContent=text;}
function array(v:string|null|undefined):string[]{try{const a=JSON.parse(v||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[];}catch{return [];}}
export async function initializeProfile(){
 if(!privateMode)return;
 try{
   const r=await privateRequest('/api/profile',{credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('HTTP '+r.status);
   const p=await r.json();
   if(typeof p.identity!=='string'||!p.identity||!p.values||typeof p.values!=='object'||Array.isArray(p.values))throw Error(tr('Некорректный профиль'));
   identity=p.identity;pdPreferences=p.capabilities?.platinumPreferences===1;cardCapability=p.capabilities?.flashcards===1;studyCapability=p.capabilities?.study===1;requestCounters=p.capabilities?.requestCounters===1;legacyAnalytics=p.capabilities?.analytics===1;
   for(const [k,v] of Object.entries(p.values))if(typeof v==='string'&&(plain.has(k)||structured.has(k)||members.has(k)||k==='recent'||k===CARD_KEY||pdKeys.has(k)&&validPlatinumPreference(k,v)))values.set(k,v);
   report(tr('Настройки аккаунта загружены.'));
 }catch{report(tr('Профиль недоступен. Изменения в этой сессии не синхронизируются; перезагрузите страницу для повторного подключения.'));}
}
export function activateProfile(){
 if(!privateMode)return;
 enabled=!!identity;
 const p=document.createElement('p');p.id='private-sync-status';p.setAttribute('role','status');p.style.cssText='font-size:.8rem;color:var(--muted);padding:4px 8px';p.textContent=tr(state);
 document.querySelector('#status')?.after(p);
 if(enabled){
  window.addEventListener('online',()=>{void flush();if(retryChoice!==undefined)void saveCounterChoice(retryChoice);});
  window.addEventListener('pagehide',()=>void flush(true));
  if(requestCounters||legacyAnalytics&&values.get('analytics-consent')==='1'){
   const section=document.getElementById('diag')?.closest('section');
   if(section){
    const row=counterControl();section.append(row);
    if(document.documentElement.dataset.platinum!=='1'&&requestCounters)document.querySelector('main')?.prepend(counterNotice(false,()=>{
     document.getElementById('settingsbtn')?.click();document.querySelector<HTMLButtonElement>('#settings [data-group=data]')?.click();row.querySelector('input')?.focus();row.scrollIntoView({block:'center'});
    }));
   }
  }
 }
}
export function authenticatedProfileIdentity(){return identity;}
export function preferenceGet(key:string):string|null{
 if(privateMode)return values.get(key)??null;
 return localStorage.getItem(key);
}
export function preferenceSet(key:string,value:string){
 if(!privateMode){localStorage.setItem(key,value);return;}
 const old=values.get(key);values.set(key,value);
 if(!enabled||old===value)return;
 let op:Op|undefined;
 if(plain.has(key)||structured.has(key)||pdPreferences&&pdKeys.has(key)&&validPlatinumPreference(key,value))op={type:'set',key,value};
 else if(members.has(key)){
   const a=new Set(array(old)),b=new Set(array(value));
   const add=[...b].filter(x=>!a.has(x)),remove=[...a].filter(x=>!b.has(x));
   if(add.length||remove.length)op={type:'members',key,add,remove};
 }else if(key==='recent'){
   const word=array(value)[0];op=word?{type:'recent',word}:{type:'clearRecent'};
 }
 if(op){queue.push(op);schedule();}
}
export function platinumPreference(key:PlatinumPreference,fallback:string){try{const v=preferenceGet(key);return validPlatinumPreference(key,v)?v!:fallback;}catch{return fallback;}}
export function savePlatinumPreference(key:PlatinumPreference,value:string){if(validPlatinumPreference(key,value))try{preferenceSet(key,value);}catch{/* Optional preference stays in this session. */}}
export function platinumPreferencesAvailable(){return !privateMode||enabled&&pdPreferences;}
export async function flushPreferences(){
 if(!privateMode)return true;
 if(!enabled||!pdPreferences)return false;
 await flush();
 for(let i=0;i<100&&running;i++)await new Promise(r=>setTimeout(r,50));
 if(queue.length&&!running)await flush();
 for(let i=0;i<100&&running;i++)await new Promise(r=>setTimeout(r,50));
 return !running&&!queue.length;
}
export function preferenceRemove(key:string){if(privateMode)values.delete(key);else localStorage.removeItem(key);}
function schedule(){report(tr('Сохраняю изменения…'));if(timer!==undefined)clearTimeout(timer);timer=setTimeout(()=>{timer=undefined;void flush();},180);}
let singleWrites=false,cardConflict=false;
async function flush(keepalive=false){
 if(!enabled||running||!queue.length)return;
 if(timer!==undefined){clearTimeout(timer);timer=undefined;}
 const ops=queue.splice(0,singleWrites?1:20);const body=JSON.stringify({identity,ops});
 running=true;let success=false;
 try{
   const response=await privateRequest('/api/profile',{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-Slovar-Profile':'1'},body,keepalive:keepalive&&body.length<16000,signal:AbortSignal.timeout(8000)});
   if(response.status===409){
    if(ops.length>1){singleWrites=true;queue.unshift(...ops);}
    else{cardConflict=true;report(tr('Лимит карточек исчерпан. Одна из правок карточек осталась только в этой вкладке.'));}
    success=true;return;
   }
   if(!response.ok)throw Error('HTTP '+response.status);
   const result=await response.json();if(result.identity!==identity)throw Error('Account changed');
   success=true;report(cardConflict?tr('Остальные изменения синхронизированы; одна из правок карточек не сохранена на сервере из-за лимита.'):tr('Синхронизировано с аккаунтом.'));
 }catch{queue.unshift(...ops);report(tr('Не удалось синхронизировать. Изменения пока только в этой сессии; повтор при следующем изменении или восстановлении сети.'));}
 finally{running=false;if(success&&queue.length)void flush(keepalive);else if(!queue.length)singleWrites=false;}
}

export function isProfileOwner(){return privateMode&&identity==='owner';}

export function saveIndexHeight(v:string){if(!privateMode||studyCapability)preferenceSet('pd-index-height',v);}
export const flashcardsAvailable=()=>!privateMode||cardCapability&&studyCapability;
export const catalogAvailable=()=>!privateMode;
// The existing private API only accepts the v1 fields. Keep additional FSRS
// state in this authenticated session, never in the browser's public profile.
const sessionCards=new Map<string,Flashcard>();
function privateCards(){
 return decodeCards(values.get(CARD_KEY)).map(c=>sessionCards.get(c.id)??c);
}
export function readFlashcards(){return privateMode?privateCards():readStudy(localStorage);}
// Same import interface as the server build. The legacy private profile
// keeps only the v1 bucket in memory and never touches public localStorage.
export const studyStorage=()=>privateMode?{
 getItem:(k:string)=>values.get(k)??null,
 setItem:(k:string,v:string)=>{values.set(k,v);},
 removeItem:(k:string)=>{values.delete(k);}
}:localStorage;
export async function applyStudyPlan(plan:{apply:()=>void}){
 if(!privateMode)return plan.apply();
 if(!enabled||!flashcardsAvailable())throw Error('Flashcards unavailable');
 const existing=new Set(privateCards().map(c=>c.id));
 plan.apply();
 for(const card of privateCards())if(!existing.has(card.id))queue.push({type:'cardPut',card:legacyCard(card)});
 if(!await flushPreferences()||cardConflict)throw Error('Study import unconfirmed');
}
function changeCard(id:string,card:Flashcard|null,expected?:Flashcard|null){
 if(!flashcardsAvailable()||card&&!validCard(card))throw Error(tr('Карточки недоступны или данные некорректны.'));
 try{
  if(!privateMode){updateStudy(localStorage,id,card,expected);return;}
  const cards=privateCards();
  ensureSameCard(cards.find(c=>c.id===id),expected);
  const next=cards.filter(c=>c.id!==id);
  if(card)next.push(card);
  values.set(CARD_KEY,encodeCards(next.map(legacyCard)));
  if(card)sessionCards.set(id,card);else sessionCards.delete(id);
  if(enabled){queue.push(card?{type:'cardPut',card:legacyCard(card)}:{type:'cardDelete',id});schedule();}
 }catch(error){
  if(error instanceof StudyConflict)throw Error(tr('Карточка уже изменилась.'));
  throw error;
 }
}
export function writeFlashcard(card:Flashcard,expected?:Flashcard|null){changeCard(card.id,card,expected);}
export function deleteFlashcard(id:string,expected?:Flashcard){changeCard(id,null,expected);}

// A preference write has its own acknowledgement and never enters the card queue.
export const countersAvailable=()=>requestCounters;
export const counterRequestAllowed=()=>enabled&&requestCounters&&retryChoice===undefined&&countersOn()&&!!document.querySelector('[data-counter-control]');
let pending=false, retryChoice:boolean|undefined;
function countersOn(){return requestCounters
 ? (values.get('service-counters')??(values.get('analytics-consent')==='0'?'0':'1'))==='1'
 : values.get('analytics-consent')==='1';}
export async function saveCounterChoice(on:boolean){
 if(!enabled||pending||(!requestCounters&&(!legacyAnalytics||on)))return;
 pending=true;retryChoice=on;refreshCounterControls();
 const key=requestCounters?'service-counters':'analytics-consent';
 try{
  const response=await privateRequest('/api/profile',{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',
   headers:{'Content-Type':'application/json','X-Slovar-Profile':'1'},signal:AbortSignal.timeout(8000),
   body:JSON.stringify({identity,ops:[{type:'set',key,value:on?'1':'0'}]})});
  if(!response.ok)throw Error();
  const ack=await response.json();
  if(ack.identity!==identity||(requestCounters?ack.requestCounters!==on:ack.values?.[key]!==(on?'1':'0')))throw Error();
  values.set(key,on?'1':'0');if(!on)values.set('analytics-consent','0');retryChoice=undefined;
 }catch{/* An uncertain response keeps the same idempotent choice available for retry. */}
 finally{pending=false;refreshCounterControls();}
}
export function counterControl(english=false){
 const box=document.createElement('div'),copy=document.createElement('span'),message=document.createElement('small'),status=document.createElement('small'),label=document.createElement('label'),check=document.createElement('input'),track=document.createElement('span'),retry=document.createElement('button');
 const title=english?'Usage statistics':tr('Статистика запросов');
 box.className='srow';copy.append(document.createTextNode(title),message,status);label.className='sw';
 check.type='checkbox';check.id='pd-service-counters';check.setAttribute('aria-label',title);check.setAttribute('aria-describedby','pd-counter-description pd-counter-status');
 message.id='pd-counter-description';status.id='pd-counter-status';status.setAttribute('role','status');
 retry.type='button';retry.className='chip';retry.textContent=english?'Retry':tr('Повторить');retry.onclick=()=>{if(retryChoice!==undefined)void saveCounterChoice(retryChoice);};
 label.append(check,track);
 message.textContent=requestCounters
  ? (english?'Weekly aggregate request counts to improve the app; no query words or account IDs in the counters. Turning off stops future counting. Already merged counts cannot be separated.':tr('Недельные сводки запросов для улучшения приложения, без слов и ID аккаунта в счётчиках. Отключение прекращает дальнейший учёт; уже объединённые данные не разделяются.'))
  : tr('На прежнем сервере включена статистика аккаунта.');
 function render(){
  const on=countersOn();
  check.checked=on;check.disabled=pending||retryChoice!==undefined||(!requestCounters&&!on);
  status.textContent=pending?(english?'Saving…':tr('Сохраняю…')):retryChoice!==undefined?(english?'Server confirmation missing.':tr('Нет подтверждения сервера.')):'';
  status.hidden=!status.textContent;retry.hidden=pending||retryChoice===undefined;
 }
 check.onchange=()=>{const on=check.checked;check.checked=countersOn();void saveCounterChoice(on);};
 box.append(copy,label,retry);render();box.dataset.counterControl='';box.addEventListener('counter-choice',render);
 return box;
}
// A neutral launcher link opens settings; clicking it never changes the choice.
export function counterNotice(english:boolean,open:()=>void){
 const link=document.createElement('button');link.type='button';link.className='pd-counter-link';link.dataset.counterNotice='';
 const render=()=>{
  const uncertain=pending||retryChoice!==undefined;
  const status=uncertain?'':countersOn()?(english?': on':tr(': вкл.')):(english?': off':tr(': выкл.'));
  link.textContent=(english?'Usage statistics':tr('Статистика запросов'))+status+' · '+(english?'Settings':tr('Настройки'));
 };
 link.onclick=open;link.addEventListener('counter-choice',render);render();return link;
}
function refreshCounterControls(){
 for(const box of document.querySelectorAll('[data-counter-control],[data-counter-notice]'))box.dispatchEvent(new Event('counter-choice'));
}
