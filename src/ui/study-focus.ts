import {type FocusKind, type FocusRound,focusKey,focusPlan,readFocus,startFocus} from '../core/practice-focus';
import {type Flashcard,type Direction} from '../core/flashcards';
import {preferenceGet} from '../private/profile-storage';
import {button,el} from './study-elements';
import {say} from './study-shelf';
import './study-focus.css';

export function focusName(kind:FocusKind){
 return kind==='quotes'?say('Пропуски в цитатах','Missing words'):say('Работа над ошибками','Weak words');
}
export function focusButtons(items:Flashcard[],cards:Map<string,Flashcard>,side:Direction,deck:string,launch:(p:FocusRound)=>void){
 const box=el('div','','pd-focus-options');
 const now=Date.now();
 for(const kind of ['quotes','errors'] as const){
  if(kind==='quotes'&&side!=='forward')continue;
  const {count,batch}=focusPlan(items,kind,side,now);
  let pending:FocusRound|undefined;
  try{pending=readFocus(preferenceGet(focusKey(kind,side)),cards,kind,side,now);}catch{/* Session reference is optional. */}
  if(deck&&pending?.deck!==deck)pending=undefined;
  if(!pending&&!count)continue;
  const play=button('',()=>launch(pending??startFocus(batch,kind,side,Date.now(),deck)));
  play.dataset.focus=kind;
  const label=pending?(pending.round.replay?say('Разобрать','Retry'):say('Продолжить','Resume'))+
    ' · '+pending.round.answered+' / '+pending.round.total:batch.length+' / '+count;
  const how=kind==='quotes'?say('Впиши слово или фразу как в тексте','Type the missing words as printed'):
    say('Сначала забытые и трудные слова','Prioritise missed and difficult words');
  play.append(el('strong',focusName(kind)),el('span',label),el('small',pending?.deck||how));
  box.append(play);
 }
 return box;
}
