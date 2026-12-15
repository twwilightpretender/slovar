import {label as t} from './reader-appearance';
import {readingContext} from '../core/reading-card';
import {contextOf,normalizePassage,type Fragment,type Passage} from '../core/reading-pair';
import {manualLanguages,type ReadingDraft} from '../core/flashcards';
import type {ReaderDocument} from './reader-files';
import './reading-actions.css';

type Selected={documentId:string;quote:string;start:number;end:number};
export type MakeReadingCard=(draft:ReadingDraft,added?:()=>void)=>void;
export type ReviewFragment=(scope:Fragment)=>boolean;

function action(name:string,fn:()=>void){
 const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=name;b.onclick=fn;return b;
}
function para(text:string){const p=document.createElement('p');p.textContent=text;return p;}
function language(value:string){
 return manualLanguages.find(l=>l===value.toLowerCase().split('-')[0])??'other';
}

export function readingActions(doc:()=>ReaderDocument,library:()=>ReaderDocument[],text:()=>string,
 page:HTMLElement,selection:()=>Selected|undefined,make:MakeReadingCard,review:ReviewFragment){
 // The pending quotation stays in this reader instance. Only explicit Save creates a card.
 let first:Passage|undefined;
 const dlg=document.createElement('dialog');dlg.id='reader-pair-dialog';
 const title=document.createElement('h2');title.id='reader-pair-title';
 dlg.setAttribute('aria-labelledby',title.id);document.body.append(dlg);
 const trigger=action('',open);
 trigger.id='reader-pair';
 trigger.setAttribute('aria-haspopup','dialog');
 trigger.addEventListener('pointerdown',e=>e.preventDefault());
 function update(){
   trigger.textContent=first?t('Вторая фраза','Second passage'):t('Пара и повтор','Pair & review');
   trigger.title=first?first.quote:t('Связать два фрагмента или повторить карточки из текста','Pair two passages or practise cards from this text');
   trigger.toggleAttribute('data-pinned',!!first);
 }
 update();
 function open(){
   const current=doc(),book=current.book,all=library();
   const s=selection(),body=text();
   const exact=s?.documentId===current.id&&body.slice(s.start,s.end)===s.quote?s:undefined;
   const quote=exact?.quote.trim()??'';
   const start=exact?exact.start+exact.quote.length-exact.quote.trimStart().length:0;
   const target=quote&&quote.length<=256?normalizePassage({
     documentId:current.id,language:language(page.lang||book?.language||''),title:book?.title||current.title,
     quote,start,...readingContext(body,start,start+quote.length)
   }):undefined;
   if(first&&!all.some(d=>d.id===first!.documentId))first=undefined;
   title.textContent=t('Два фрагмента','Two passages');
   const close=action(t('Закрыть','Close'),()=>dlg.close());close.classList.add('reader-pair-close');
   const header=document.createElement('header');header.append(title,close);dlg.replaceChildren(header);
   const pin=(p:Passage)=>{first=p;update();dlg.close();window.getSelection()?.removeAllRanges();trigger.focus({preventScroll:true});};
   if(first){
     const a=first;
     const caption=para(a.title+' · '+a.quote);caption.className='reading-pin';dlg.append(caption);
     if(target&&(target.documentId!==a.documentId||target.start!==a.start||target.quote!==a.quote)){
       const create=action(t('Связать в карточке','Pair on one card'),()=>{
         dlg.close();
         make({...a,answer:target.quote,pair:{other:target,firstContext:contextOf(a),gloss:''}},
           ()=>{first=undefined;update();});
       });
       create.id='reader-pair-create';dlg.append(para(target.title+' · '+target.quote),create);
     }else dlg.append(para(t('Открой вторую книгу и выдели эквивалент. Первая фраза останется здесь до закрытия страницы.','Open another book and select a matching passage. The first is kept until the page closes.')));
     dlg.append(action(t('Убрать первую фразу','Unpin first passage'),()=>{first=undefined;update();dlg.close();}));
   }else if(target){
     dlg.append(para(target.quote));
     const hold=action(t('Закрепить первую фразу','Pin first passage'),()=>pin(target));
     hold.id='reader-pair-pin';dlg.append(hold,para(t('Затем открой другую книгу, выдели эквивалент и нажми «Вторая фраза».','Then select the equivalent in another book and choose “Second passage”.')));
   }else dlg.append(para(t('Выдели до 256 символов для первой стороны карточки. Вторую можно выбрать в другой книге.','Select up to 256 characters for the first side. Pick the other side in a different book.')));
   const heading=document.createElement('h3');heading.textContent=t('Повторить без оценки','Practise without grading');
   const status=para('');status.setAttribute('role','status');
   dlg.append(heading,para(t('До десяти карточек из текста. Сроки и текущее занятие сохранятся.','Up to ten linked cards. Your schedule and current session stay unchanged.')));
   const section=(name:string,scope:Fragment,id:string)=>{
     const btn=action(name,()=>{
       try{
         if(review(scope))dlg.close();
         else status.textContent=t('Здесь пока нет карточек. Выдели слово и нажми «В карточку».','No linked cards here yet. Select a word and choose “Make card”.');
       }catch{status.textContent=t('Не удалось открыть карточки.','Could not open the cards.');}
     });
     btn.id='reader-review-'+id;dlg.append(btn);
   };
   if(exact)section(t('Выделенный фрагмент','Selection'),{documents:[current.id],selection:{start:exact.start,end:exact.end}},'selection');
   const docs=book?all.filter(d=>d.book?.id===book.id):[current];
   const pdf=book?.format==='pdf';
   const part=book?docs.filter(d=>pdf?d.book?.page===book.page:d.book?.path===book.path):docs;
   section(!book?t('Этот текст','This text'):pdf?t('Эта страница','This page'):t('Эта глава','This chapter'),{documents:part.map(d=>d.id)},'section');
   if(docs.length>part.length)section(t('Вся книга','Whole book'),{documents:docs.map(d=>d.id)},'book');
   dlg.append(status);
   update();dlg.showModal();
 }
 return trigger;
}
