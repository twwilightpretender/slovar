import {tr} from './locale';
import {coverById} from './platinum-covers';
import { languages } from './library-meta';
export interface ConceptArticle {sourceId:string;source:string;heading:string;text:string}
export interface ConceptResult {articles:ConceptArticle[];searched:number;unavailable?:boolean}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function attachConceptCompare(dialog:HTMLDialogElement,lookup:(word:string,language:string)=>Promise<ConceptResult>,openWord:(word:string)=>void){
 const form=dialog.querySelector<HTMLFormElement>('form')!;
 const inputArea=dialog.querySelector<HTMLElement>('.concept-inputs')!;
 const output=dialog.querySelector<HTMLElement>('.concept-results')!;
 const status=dialog.querySelector<HTMLElement>('.concept-status')!;
 let seq=0;
 const fields=['de','fr','en','ru'].map(language=>{
   const label=el('label');label.append(el('span',tr(languages[language])));
   const input=el('input');input.type='text';input.lang=language;input.placeholder=tr('Понятие');input.maxLength=180;input.autocomplete='off';input.setAttribute('aria-label',tr(languages[language]));
   label.append(input);inputArea.append(label);return {language,input};
 });
 form.oninput=()=>{seq++;status.textContent='';output.replaceChildren();};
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
       if(res.articles.length){const button=el('button',tr('В словарях'));button.type='button';button.className='chip';button.onclick=()=>{dialog.close();openWord(item.word);};col.append(button);}
       output.append(col);
     });
   }catch(error){if(seq===id)status.textContent=tr('Не удалось прочитать статьи: ')+String(error);}
 };
 dialog.querySelector<HTMLButtonElement>('.concept-close')!.onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{seq++;});
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 return {open(word?:string){if(word&&!fields.some(f=>f.input.value))fields[0].input.value=word;if(!dialog.open)dialog.showModal();fields[0].input.focus();}};
}
