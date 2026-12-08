const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function historicalRows(art:HTMLElement){
 const rows:{node:HTMLElement;date:string;year:number|null;head:string;sense:string;author:string;text:string}[]=[];
 for(const entry of art.querySelectorAll('.entryContent')){
  const head=entry.querySelector('.hwLabel')?.textContent?.trim()||'';let sense='',sub='';
  for(const node of entry.querySelectorAll<HTMLElement>('.def,.subdef,.quotation')){
   if(node.matches('.def')){sense=node.textContent?.trim()||'';sub='';continue;}
   if(node.matches('.subdef')){sub=node.textContent?.trim()||'';continue;}
   const date=node.querySelector(':scope > b:first-child')?.textContent?.trim()||'';
   const m=/^(?:[ac]\.?\s*)?(\d{3,4})$/i.exec(date);
   rows.push({node,date,year:m?Number(m[1]):null,head,sense:[sense,sub].filter(Boolean).join(' '),author:node.querySelector(':scope > .smallCaps')?.textContent?.trim()||'',text:node.textContent?.trim()||''});
  }
 }
 return rows;
}
export function openHistorical(art:HTMLElement){
 const rows=historicalRows(art),dlg=el('dialog');dlg.className='lex-dialog historical-dialog';dlg.setAttribute('aria-label','OED Historical Explorer');
 const close=el('button','Закрыть');close.className='chip';close.onclick=()=>dlg.close();
 const title=el('h2','OED Historical Explorer'),note=el('p','Цитаты текущей статьи. Авторская датировка сохраняется; сложные или неоднозначные даты остаются без числовой классификации. Контекст — ближайшее предшествующее размеченное значение.');
 const search=el('input');search.placeholder='Автор, источник, текст…';search.setAttribute('aria-label','Поиск по цитатам');
 const century=el('select');century.setAttribute('aria-label','Столетие');century.add(new Option('Все даты',''));for(const c of [...new Set(rows.flatMap(r=>r.year===null?[]:[Math.ceil(r.year/100)]))].sort((a,b)=>a-b))century.add(new Option(c+' век',String(c)));century.add(new Option('Неразобранные даты','unknown'));
 const sense=el('select');sense.setAttribute('aria-label','Контекст значения');sense.add(new Option('Все значения',''));const senses=[...new Set(rows.map(r=>r.head+' · '+r.sense))];senses.forEach((s,i)=>sense.add(new Option(s.slice(0,180),String(i))));
 const count=el('p'),list=el('div');let offset=0;const more=el('button','Ещё 100');more.className='chip';
 const render=()=>{const q=search.value.toLowerCase(),selected=rows.filter(r=>(!q||(r.text+' '+r.author).toLowerCase().includes(q))&&(!century.value||(century.value==='unknown'?r.year===null:r.year!==null&&Math.ceil(r.year/100)===Number(century.value)))&&(!sense.value||senses[Number(sense.value)]===r.head+' · '+r.sense));count.textContent=selected.length+' / '+rows.length+' цитат';list.replaceChildren();for(const r of selected.slice(0,offset+100)){const item=el('section');item.className='historical-row';item.append(el('small',r.head+' · '+r.sense),el('p',r.text));const jump=el('button','К оригиналу');jump.className='chip';jump.onclick=()=>{dlg.close();if(r.node.isConnected)r.node.scrollIntoView({block:'center'});};item.append(jump);list.append(item);}more.hidden=selected.length<=offset+100;};
 for(const x of [search,century,sense])x.addEventListener('input',()=>{offset=0;render();});more.onclick=()=>{offset+=100;render();};
 dlg.append(close,title,note,search,century,sense,count,list,more);document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();render();
}