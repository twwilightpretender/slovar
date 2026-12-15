import {contextOf,type ReadingPair} from '../core/reading-pair';
import {uiEnglish} from './locale';

export function pairContext(pair:ReadingPair,first:string,reverse=false,editor=false){
 const details=document.createElement('div');details.className='pd-pair-details';
 const rows=[[first,pair.firstContext],[pair.other.title,contextOf(pair.other)]];
 for(const [name,context] of reverse?rows.reverse():rows){
   const source=document.createElement('small');source.textContent=name;
   const quote=document.createElement('p');quote.dir='auto';quote.textContent=context;
   details.append(source,quote);
 }
 if(!editor&&pair.gloss){
   const note=document.createElement('strong');note.textContent=pair.gloss;note.dir='auto';details.append(note);
 }
 if(editor&&import.meta.env.MODE==='private-unified'){
   const note=document.createElement('small');
   note.textContent=uiEnglish()?'Both excerpts will be saved with the card in your profile.':'Вместе с карточкой в профиле сохранятся оба отрывка.';
   details.append(note);
 }
 return details;
}
