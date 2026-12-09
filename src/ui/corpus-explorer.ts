import {tr} from './locale';
import type {ArticlePart} from '../core/protocol';
export interface CorpusRow {word:string;rank:number;dice:string;freq:string}
export interface CorpusGroup {relation:string;rows:CorpusRow[]}
export function corpusGroups(html:string):CorpusGroup[]{
 const t=document.createElement('template');t.innerHTML=html;const groups:CorpusGroup[]=[];
 for(const table of t.content.querySelectorAll('table')){
  const heads=[...table.querySelectorAll('thead th')].map(e=>e.textContent?.trim()||'');
  if(heads.length!==3||heads[1]!=='logDice'||heads[2]!=='Freq.')continue;
  const rows:CorpusRow[]=[];
  for(const tr of table.querySelectorAll('tbody tr')){
   const cells=[...tr.querySelectorAll('td')].map(e=>e.textContent?.trim()||''),m=cells[0]?.match(/^(\d+)\.\s*(.+)$/u);
   if(cells.length===3&&m&&/^-?\d+(?:\.\d+)?$/.test(cells[1])&&/^\d+$/.test(cells[2]))rows.push({word:m[2],rank:Number(m[1]),dice:cells[1],freq:cells[2]});
  }
  if(rows.length)groups.push({relation:heads[0],rows});
 }
 return groups;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function openCorpus(initial:string,lookup:(word:string)=>Promise<ArticlePart[]>,current:()=>boolean){
 const dlg=el('dialog');dlg.className='lex-dialog corpus-dialog';dlg.setAttribute('aria-label','DWDS Concept Explorer');
 const close=el('button',tr('Закрыть'));close.type='button';close.className='chip';close.onclick=()=>dlg.close();
 const title=el('h2','DWDS Concept Explorer'),note=el('p',tr('Сопоставление одного локального издания Wortprofil. Отношения и числа сохраняются как в источнике. Прочерк — нет строки в выгрузке, не нулевая частота.'));
 const fields=el('div');fields.className='corpus-fields';const inputs=Array.from({length:4},(_,i)=>{const a=el('input');a.placeholder=tr('Понятие ')+(i+1);a.setAttribute('aria-label',a.placeholder);if(i===0)a.value=initial;fields.append(a);return a;});
 const run=el('button',tr('Сравнить'));run.type='button';run.className='btn';const status=el('p');status.setAttribute('role','status');
 const relation=el('select');relation.setAttribute('aria-label',tr('Синтаксическое отношение'));const filter=el('input');filter.type='search';filter.placeholder=tr('Фильтр коллокатов…');filter.setAttribute('aria-label',tr('Фильтр коллокатов'));
 const result=el('div');result.className='corpus-result';relation.hidden=filter.hidden=true;let serial=0;
 run.onclick=async()=>{const token=++serial,words=[...new Set(inputs.map(i=>i.value.trim()).filter(Boolean))];result.replaceChildren();relation.hidden=filter.hidden=true;if(!current()||!words.length){status.textContent=tr('Укажите понятия из подключённого словаря.');return;}run.disabled=true;status.textContent=tr('Читаю Wortprofil…');
  try{const profiles=await Promise.all(words.map(async word=>{const parts=await lookup(word),entries=parts.flatMap(p=>p.entries),matches=entries.filter(e=>e.h===word);return {word,groups:matches.length===1?corpusGroups(matches[0].html):[],ambiguous:matches.length>1};}));
   if(token!==serial||!current()||!dlg.open)return;const relations=[...new Set(profiles.flatMap(p=>p.groups.map(g=>g.relation)))];relation.replaceChildren(...relations.map(r=>new Option(r,r)));relation.hidden=filter.hidden=!relations.length;
   const render=()=>{result.replaceChildren();const groups=profiles.map(p=>p.groups.filter(g=>g.relation===relation.value).flatMap(g=>g.rows));const q=filter.value.toLowerCase(),keys=[...new Set(groups.flatMap(g=>g.map(r=>r.word)))].filter(w=>w.toLowerCase().includes(q));
    const table=el('table'),head=el('tr');head.append(el('th',tr('Коллокат')),...words.map(w=>el('th',w+' · logDice / Freq.')));table.append(head);
    for(const k of keys){const tr=el('tr');tr.append(el('td',k));for(const g of groups){const cells=g.filter(r=>r.word===k);tr.append(el('td',cells.length?cells.map(r=>r.dice+' / '+r.freq).join('; '):'—'));}table.append(tr);}
    result.append(table);status.textContent=keys.length+tr(' коллокатов')+profiles.filter(p=>!p.groups.length).map(p=>' · '+p.word+': '+(p.ambiguous?tr('неоднозначный заголовок'):tr('нет точного профиля'))).join('');
   };relation.onchange=filter.oninput=render;render();
  }catch(e){if(token===serial)status.textContent=String(e);}finally{run.disabled=false;}
 };
 dlg.append(close,title,note,fields,run,status,relation,filter,result);document.body.append(dlg);dlg.addEventListener('close',()=>{serial++;dlg.remove();},{once:true});dlg.showModal();if(initial)run.click();
}
