import {tr,uiEnglish} from './locale';
import {coverById} from './platinum-covers';
import { languages } from './library-meta';
export interface ConceptArticle {sourceId:string;source:string;heading:string;text:string}
export interface ConceptResult {articles:ConceptArticle[];searched:number;unavailable?:boolean}
export interface ConceptSeed {word:string;language?:string;localReader?:boolean}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function attachConceptCompare(dialog:HTMLDialogElement,lookup:(word:string,language:string)=>Promise<ConceptResult>,openWord:(word:string,localReader:boolean)=>void){
 const form=dialog.querySelector<HTMLFormElement>('form')!;
 const inputArea=dialog.querySelector<HTMLElement>('.concept-inputs')!;
 const output=dialog.querySelector<HTMLElement>('.concept-results')!;
 const status=dialog.querySelector<HTMLElement>('.concept-status')!;
 const offer=el('div');offer.className='concept-offer';offer.hidden=true;inputArea.before(offer);
 const en=uiEnglish();
 const examples:Record<string,string>={de:'Buch',fr:'livre',en:'book',ru:'книга',la:'liber',grc:'βιβλίον'};
 let seq=0;
 // A private reading session must neither leak terms into history nor erase
 // a comparison that the user was already writing before opening the book.
 let draft:Map<HTMLInputElement,string>|undefined;
 const createField=(language:string)=>{
   const label=el('label');label.append(el('span',tr(languages[language])));
   const input=el('input');input.type='text';input.lang=language;input.placeholder=(en?'e.g. ':'Например, ')+examples[language];input.maxLength=180;input.autocomplete='off';input.setAttribute('aria-label',tr(languages[language]));
   label.append(input);inputArea.append(label);return {language,input};
 };
 const fields=['de','fr','en','ru'].map(createField);
 let automatic:HTMLInputElement|undefined;
 const invalidate=()=>{seq++;status.textContent='';output.replaceChildren();};
 const hideOffer=()=>{offer.hidden=true;offer.replaceChildren();};
 form.oninput=e=>{
   if(e.target===automatic)automatic=undefined;
   invalidate();
 };
 function open(seed?:ConceptSeed){
   hideOffer();
   if(seed?.localReader&&!draft){
     draft=new Map(fields.map(({input})=>[input,input===automatic?'':input.value]));
   }
   // Only replace an untouched suggestion. The other fields are the reader's draft.
   const word=seed?.word.trim();
   const language=seed?.language;
   if(automatic&&(!word||automatic.lang!==language||automatic.value!==word)){
     automatic.value='';automatic=undefined;invalidate();
   }
   if(word&&(language==='la'||language==='grc')&&!fields.some(f=>f.language===language)){
     fields.push(createField(language));
   }
   for(let i=fields.length-1;i>=4;i--){
     if(!fields[i].input.value&&(!word||fields[i].language!==language)){
       fields[i].input.parentElement!.remove();fields.splice(i,1);
     }
   }
   const target=fields.find(f=>f.language===language)?.input;
   const insert=(input:HTMLInputElement)=>{
     if(!word)return;
     if(input.value!==word){input.value=word;automatic=input;invalidate();}
     hideOffer();
   };
   if(word){
     if(target&&(!target.value.trim()||target.value===word))insert(target);
     else{
       // Unknown language or occupied field. Never silently assign a word to German.
       offer.hidden=false;
       offer.append(el('span',(en?'Insert “':'Подставить «')+word+(en?'”':'»')));
       for(const {input,language} of fields){
         if(target&&target!==input)continue;
         const title=tr(languages[language]);
         const b=el('button',input.value.trim()?(en?'Replace · ':'Заменить · ')+title:title);
         b.type='button';b.className='chip';
         b.onclick=()=>{insert(input);input.focus();};
         offer.append(b);
       }
     }
   }
   if(!dialog.open)dialog.showModal();
   dialog.scrollTop=0;
   if(matchMedia('(pointer: fine)').matches){
     const next=offer.querySelector('button')??fields.find(f=>!f.input.value.trim())?.input??target??fields[0].input;
     next.focus({preventScroll:true});
   }
 }
 form.onsubmit=async e=>{
   e.preventDefault();const id=++seq;const items=fields.map(f=>({language:f.language,word:f.input.value.trim()})).filter(x=>x.word);
   output.replaceChildren();
   if(items.length<2){status.textContent=tr('Введи как минимум два понятия.');return;}
   status.textContent=tr('Поиск точных статей в локальных словарях…');
   try{
     const responses=await Promise.all(items.map(x=>lookup(x.word,x.language)));
     if(id!==seq||!dialog.open)return;
     status.textContent=tr('Статьи из включённых источников соответствующего исходного языка. Сопоставление выполняешь ты: автоматической семантической эквивалентности здесь нет.');
     responses.forEach((res,i)=>{
       const item=items[i],col=el('section');col.className='concept-column';col.lang=item.language;
       const title=el('h3',item.word);const label=el('p',tr(languages[item.language])+' · '+res.searched+tr(' источников'));label.className='fr-note';
       col.append(title,label);
       if(res.unavailable)col.append(el('p',tr('Библиотека ещё не готова.')));
       else if(!res.articles.length)col.append(el('p',tr('Нет точной статьи. Проверь исходный язык источников в библиотеке.')));
       for(const entry of res.articles){
         const card=el('details');card.className='card concept-source';
         const head=el('summary',entry.source+' · '+entry.heading);if(document.documentElement.dataset.platinum){const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(entry.sourceId);head.prepend(img);}const body=el('div',entry.text);body.className='concept-text';
         card.append(head,body);col.append(card);
       }
       if(res.articles.length){const button=el('button',tr('В словарях'));button.type='button';button.className='chip';button.onclick=()=>{dialog.close();openWord(item.word,!!draft);};col.append(button);}
       output.append(col);
     });
   }catch(error){if(seq===id)status.textContent=tr('Не удалось прочитать статьи: ')+String(error);}
 };
 dialog.querySelector<HTMLButtonElement>('.concept-close')!.onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{
   if(dialog.open)return;
   seq++;hideOffer();
   if(draft){
     for(const {input} of fields)input.value=draft.get(input)??'';
     draft=undefined;automatic=undefined;invalidate();
   }
 });
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 return {open};
}
