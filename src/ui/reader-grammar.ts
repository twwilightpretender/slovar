import {constructionAt,constructions,grammarCloze,rules,type Construction} from '../core/reading-grammar';
import type {ReadingDraft} from '../core/flashcards';
import type {ReaderDocument} from './reader-files';
import {label} from './reader-appearance';
import {uiEnglish} from './locale';
import './reader-grammar.css';

type Excerpt={documentId:string;quote:string;start:number;end:number};
type Pdf={visible:()=>boolean;range:(start:number,end:number)=>Range|undefined};

export function attachGrammar(page:HTMLElement,bar:HTMLElement,doc:()=>ReaderDocument,text:()=>string,
  selection:()=>Excerpt|undefined,original?:Pdf,createCard?:(draft:ReadingDraft)=>void){
  const button=(caption:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:caption});
  const toggle=button(''),box=document.createElement('section');
  toggle.id='reader-grammar';box.id='reader-grammar-info';
  box.hidden=true;box.setAttribute('aria-live','polite');
  toggle.setAttribute('aria-controls',box.id);
  toggle.onpointerdown=e=>e.preventDefault();
  bar.append(toggle);
  const pdf=document.getElementById('reader-pdf-original');
  const words=page.getElementsByClassName('reader-word') as HTMLCollectionOf<HTMLElement>;
  let enabled=false,chosen:Construction|undefined,request=0;
  let pdfHits:Construction[]|undefined;
  const pdfRanges=new Map<number,Range>();

  function caption(selected:boolean){
    toggle.textContent=selected?label('Объяснить выделение','Explain selection'):
      enabled?label('Скрыть грамматику','Hide grammar'):label('Показать грамматику','Show grammar');
    if(selected)toggle.removeAttribute('aria-pressed');
    else toggle.setAttribute('aria-pressed',String(enabled));
  }

  // The text reader already stores each word's UTF-16 offset. Binary search
  // avoids walking an entire chapter for every marker while scrolling.
  function lowerBound(test:(el:HTMLElement)=>boolean){
    let a=0,b=words.length;
    while(a<b){
      const m=(a+b)>>>1;
      if(test(words[m]))b=m;else a=m+1;
    }
    return a;
  }
  const offset=(word:HTMLElement)=>Number(word.dataset.offset);
  function range(start:number,end:number){
    if(original?.visible()){
      const cached=pdfRanges.get(start);
      if(cached)return cached;
      const r=original.range(start,end);
      if(r)pdfRanges.set(start,r);
      return r;
    }
    const a=words[lowerBound(w=>offset(w)>start)-1],b=words[lowerBound(w=>offset(w)>=end)-1];
    if(!(a?.firstChild instanceof Text)||!(b?.firstChild instanceof Text)||
      start-offset(a)>a.firstChild.length||end-offset(b)>b.firstChild.length)return;
    const r=document.createRange();
    r.setStart(a.firstChild,start-offset(a));r.setEnd(b.firstChild,end-offset(b));
    return r;
  }

  function visible(){
    const inPdf=original?.visible(),host=inPdf?pdf:page;
    if(!host?.clientHeight)return [];
    const rect=host.getBoundingClientRect(),source=text();
    if(inPdf){
      // A PDF part is immutable. Reuse its ranges until the text layer
      // changes, including while panning and reading multi-column pages.
      pdfHits??=constructions(source,page.lang);
      return pdfHits.filter(hit=>hit.parts.some(p=>{
        const bounds=range(p.start,p.end)?.getBoundingClientRect();
        return bounds&&bounds.bottom>=rect.top&&bounds.top<=rect.bottom&&bounds.right>=rect.left&&bounds.left<=rect.right;
      }));
    }
    const first=words[lowerBound(w=>w.getBoundingClientRect().bottom>=rect.top)];
    if(!first)return [];
    const next=words[lowerBound(w=>w.getBoundingClientRect().top>rect.bottom)];
    const start=offset(first),end=next?offset(next):source.length;
    const from=Math.max(0,start-256);
    return constructions(source.slice(from,end+256),page.lang,from)
      .filter(hit=>hit.parts.some(part=>part.end>start&&part.start<end));
  }

  function mark(name:string,hits:Construction[]){
    if(!CSS.highlights||typeof Highlight==='undefined')return;
    CSS.highlights.delete(name);
    const ranges=hits.flatMap(hit=>hit.parts.map(p=>range(p.start,p.end))).filter((r):r is Range=>!!r);
    if(ranges.length)CSS.highlights.set(name,new Highlight(...ranges));
  }
  function paint(){
    const hits=enabled?visible():[];
    if(hits.length&&box.dataset.empty)hide();
    mark('reader-grammar-all',hits);
    mark('reader-grammar-active',chosen?[chosen]:[]);
    return hits;
  }
  function schedule(){
    if(!enabled||request)return;
    request=requestAnimationFrame(()=>{request=0;paint();});
  }
  for(const host of [page,pdf])if(host){
    host.addEventListener('scroll',schedule,{passive:true});
    new ResizeObserver(schedule).observe(host);
  }

  function hide(){
    box.hidden=true;delete box.dataset.empty;box.replaceChildren();chosen=undefined;
    mark('reader-grammar-active',[]);
  }
  function show(hit?:Construction,message=''){
    hide();
    chosen=hit;
    const close=button('×');
    close.setAttribute('aria-label',label('Закрыть подсказку','Close hint'));
    close.onclick=hide;
    const title=document.createElement('strong');
    title.textContent=hit?.rule??message;
    box.append(close,title);
    if(hit){
      const info=rules[hit.rule],example=document.createElement('em');
      title.lang=example.lang=page.lang;
      example.textContent=info.example;
      box.append(' ',label(info.ru,info.en),' ',example);
      const source=doc(),draft=grammarCloze(text(),hit,uiEnglish());
      if(createCard&&draft){
        const review=button(label('В повторение','Add to review'));
        review.id='reader-grammar-review';
        review.onclick=()=>{
          if(doc().id!==source.id||text().slice(draft.start,draft.start+draft.quote.length)!==draft.quote)return;
          const book=source.book;
          const locator=book?.page?' · '+label('с. ','p. ')+(book.pageLabel||book.page):'';
          const deck=book?.title??source.title;
          const title=deck.slice(0,256-locator.length)+locator;
          createCard({...draft,documentId:source.id,title,deck,language:page.lang});
        };
        box.append(' ',review);
      }
    }
    box.hidden=false;
    mark('reader-grammar-active',hit?[hit]:[]);
  }

  toggle.onclick=()=>{
    const s=selection();
    if(s&&s.documentId===doc().id&&text().slice(s.start,s.end)===s.quote){
      show(constructionAt(text(),page.lang,s.start,s.end),
        label('Не удалось уверенно определить один оборот. Попробуйте выделить его точнее.',
          'Could not identify a single construction. Try a more precise selection.'));
      return;
    }
    hide();
    enabled=!enabled;caption(false);
    const hits=paint();
    if(!enabled)return;
    if(!hits.length){
      show(undefined,label('Здесь нет уверенных совпадений.','No clear matches in view.'));
      box.dataset.empty='1';
    }
    else if(!CSS.highlights||typeof Highlight==='undefined'){
      show(undefined,label('Обороты в тексте','Constructions in view'));
      for(const hit of hits){
        const choose=button(hit.rule);choose.onclick=()=>show(hit);box.append(choose);
      }
    }
  };

  function reset(){
    hide();pdfHits=undefined;pdfRanges.clear();
    toggle.hidden=(page.hidden&&!original?.visible())||!['fr','de'].includes(page.lang);
    if(toggle.hidden)enabled=false;
    caption(false);paint();
  }
  function view(mode:'dictionary'|'reading'|'off'){
    if(mode==='off'){enabled=false;reset();}
    // The compact reader is hidden while its dictionary article is open.
    const host=mode==='dictionary'?document.getElementById('reader-lookup'):bar;
    host?.before(box);
  }
  return {reset,view,caption,lookup(start?:number){
    const hit=start===undefined||toggle.hidden?undefined:constructionAt(text(),page.lang,start);
    if(hit)show(hit);else hide();
  }};
}
