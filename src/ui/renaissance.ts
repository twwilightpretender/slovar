import {tr} from './locale';
import {isBbi,isActivator,isRey,isOxford,isDwdsProfile,isDwdsArticle,isCollins,bbiDefinitions} from '../core/renaissance';
// These editions use dictionary-specific elements as containers for definitions.
// Translate just the known vocabulary in an inert template. The normal HTML
// sanitizer still processes the result, including all descendants and links.
const latinSlob = /^(?:Redmond2005-eng-lat|Lewis1890-lat-eng|Simpson1959-lat-eng|Poliachev2002-rus-lat)\.slob$/i;
const latinTags = new Map(Object.entries({
 dictionary:'div',entryfree:'div',entry:'div',headword:'strong',orth:'strong',sense:'div',
 gramgrp:'span',gram:'i',gramm:'i',itype:'i',pos:'i',gen:'i',etym:'span',usg:'i',lbl:'i',
 emph:'em',trans:'span',foreign:'span',dtrn:'span',hi:'em',ex:'div',ex_orig:'i',
 ex_tran:'span',def_comment:'span',refs:'span'
}));
const chambersTags = new Map(Object.entries({
 wt:'div',dtype1:'div',dtype2:'div',ct:'span',gender:'i',eg:'div',liaison:'span',
 ls:'span',indicateur:'i',indicateurdomaine:'i',trademark:'span',etcetera:'span'
}));
const activatorTags = new Map([['idx:iform','span']]);
function dictionaryMarkup(html:string,tags:Map<string,string>){
 const template=document.createElement('template');
 template.innerHTML=html;
 const doc=template.content.ownerDocument;
 for(const el of template.content.querySelectorAll('*')){
  if(el.namespaceURI!=='http://www.w3.org/1999/xhtml')continue;
  let tag=tags.get(el.localName);
  if(tags===latinTags&&el.localName==='form'){
   // TEI "form" wraps the spelling and grammatical labels, never controls.
   if([...el.attributes].some(a=>a.name!=='opt')||!el.querySelector('orth')||
      el.querySelector('input,button,select,textarea,fieldset,object,output'))continue;
   tag='div';
  }
  if(!tag)continue;
  const next=doc.createElement(tag);
  while(el.firstChild)next.append(el.firstChild);
  el.replaceWith(next);
 }
 return template.innerHTML;
}
export function lexBefore(name:string,html:string){
 if(latinSlob.test(name))return dictionaryMarkup(html,latinTags);
 if(/^Larousse Chambers\.mdx$/i.test(name))return dictionaryMarkup(html,chambersTags);
 if(isCollins(name))return html.replace(/<a\s+href="entry:\/\/<font[^>]*><b>([^<>]+)<\/b><\/font>"/gi,(_,target:string)=>{const t=document.createElement('template');t.innerHTML=target;const value=t.content.textContent?.trim()||'';return '<a class="lex-collins-repaired" href="entry://'+encodeURIComponent(value)+'"';});
 if(isActivator(name)){
  const linked=html.replace(/<a\s+name=(['"])(filepos\d+)\1(?=\s|\/?>)/gi,'<a id="$2"');
  return /<idx:iform[\s>]/i.test(linked)?dictionaryMarkup(linked,activatorTags):linked;
 }
 if(!isBbi(name))return html;
 return html.replace(/<entry(?:\s[^<>]*)?>/gi,'<div class="bbi-entry">').replace(/<\/entry\s*>/gi,'</div>').replace(/<\/?z\s*>/gi,'');
}
function link(text:string,key:string,kind:string){
 const a=document.createElement('a');a.textContent=text;a.href='#';a.dataset.lexKey=key;a.dataset.lexKind=kind;a.className='lex-link';return a;
}
export function lexAfter(name:string,body:string,heading='',legend=false){
 if(!isBbi(name)&&!isActivator(name)&&!isRey(name)&&!isOxford(name)&&!isDwdsProfile(name)&&!isDwdsArticle(name)&&!isCollins(name)&&!legend)return body;
 const doc=new DOMParser().parseFromString(body,'text/html');
 if(isBbi(name)){
  // Restrict interactive codes to the same leading notation as the index.
  for(const n of doc.querySelectorAll('.number,.header')){
   const t=n.nextSibling;if(t?.nodeType!==3)continue;
   const m=/^(\s*\()([A-S]|d|s)(?=[;),\s])/.exec(t.textContent||'');if(!m)continue;
   const raw=t.textContent||'';t.replaceWith(doc.createTextNode(m[1]),link(m[2],m[2],'bbi'),doc.createTextNode(raw.slice(m[0].length)));
  }
  for(const a of doc.querySelectorAll<HTMLAnchorElement>('a[data-w]'))if(['\x60 Verb Patterns','\x60 Abbreviations'].includes(a.dataset.w||'')){a.dataset.lexKind='bbi-help';a.dataset.lexKey=a.dataset.w!;delete a.dataset.w;a.href='#';}
  for(const b of doc.querySelectorAll('font>b')){const k=b.textContent?.trim()||'';if(/^[A-Sds](?:,\s*d)?$/.test(k)&&bbiDefinitions(body).size>0){const v=k.split(',').map(s=>s.trim());b.replaceChildren(...v.flatMap((x,i)=>i?[doc.createTextNode(', '),link(x,x,'bbi')]:[link(x,x,'bbi')]));}}
 }else if(isActivator(name)){
  for(const a of doc.querySelectorAll<HTMLAnchorElement>('a[href]')){const k=a.getAttribute('href')?.match(/^#(filepos\d+)$/i)?.[1];if(k){a.dataset.lexKey=k;a.dataset.lexKind='activator';a.classList.add('lex-link');}}
  // IDs survive the sanitizer; duplicates in the same record are collapsed
  // only at lookup time, not by altering the dictionary text.
  const seen=new Set<string>();
  for(const a of doc.querySelectorAll<HTMLElement>('[id^="filepos"]')){const k=a.id;if(!/^filepos\d+$/.test(k))continue;if(seen.has(k)){a.removeAttribute('id');continue;}seen.add(k);const b=link('↗',k,'activator-back');b.title=tr('Обратные отсылки Longman');b.setAttribute('aria-label',tr('Обратные отсылки Longman'));a.before(b);}
 }
 if(isOxford(name)){
  const bar=doc.createElement('div');bar.className='lex-toolbar';bar.append(link(tr('Обратный поиск сочетаний'),'oxford-home','oxford'));doc.body.prepend(bar);
  for(const p of doc.querySelectorAll<HTMLElement>('.ocd_co')){const k=p.textContent?.trim();if(k&&k.length<=160&&!p.closest('a')){const a=link('',k,'oxford');p.replaceWith(a);a.append(p);}}
 }
 if(isDwdsProfile(name)){const bar=doc.createElement('div');bar.className='lex-toolbar';bar.append(link(tr('Сравнить корпусные профили'),heading,'dwds'));doc.body.prepend(bar);}
 if(isDwdsArticle(name))for(const p of doc.querySelectorAll<HTMLElement>('.more-relations')){
  const d=doc.createElement('details'),summary=doc.createElement('summary');summary.textContent=tr('Дополнительные связи · ')+p.querySelectorAll('a[data-w]').length;
  p.classList.remove('more-relations');p.style.removeProperty('display');p.replaceWith(d);d.append(summary,p);
 }
 if(isCollins(name))for(const a of doc.querySelectorAll<HTMLAnchorElement>('a.lex-collins-repaired[data-w]')){a.dataset.lexKind='collins-link';a.dataset.lexKey=a.dataset.w!;a.href='#';delete a.dataset.w;}
 if(isRey(name)){
  const bar=doc.createElement('div');bar.className='lex-toolbar';
  bar.append(link('Histoire des mots','rey-home','rey'),link('Famille · '+heading,'family:'+heading,'rey'));
  doc.body.prepend(bar);
  for(const a of doc.querySelectorAll<HTMLAnchorElement>('a[data-w]')){a.dataset.lexKind='rey-link';a.dataset.lexKey=a.dataset.w!;a.href='#';delete a.dataset.w;}
 }
 if(legend){
  const bar=doc.createElement('div');bar.className='lex-toolbar';bar.append(link(tr('Сокращения'),'legend:','legend'));doc.body.prepend(bar);
  for(const p of doc.querySelectorAll<HTMLElement>('.p')){const k=p.textContent?.trim();if(k&&k.length<=80){const a=link('', 'legend:'+k,'legend');p.replaceWith(a);a.append(p);}}
 }
 return doc.body.innerHTML;
}
