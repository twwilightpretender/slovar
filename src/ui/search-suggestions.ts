import {key} from '../core/normalize';
import type {Hit} from '../core/protocol';
import {uiEnglish} from './locale';
import {esc} from './render';
import './search-suggestions.css';

function highlight(heading:string,query:string){
  const length=key(query).length;
  let n=0,i=0;
  for(;i<heading.length&&n<length;i++)if(key(heading[i]).length)n++;
  return `<mark>${esc(heading.slice(0,i))}</mark>${esc(heading.slice(i))}`;
}

export function searchSuggestions(input:HTMLInputElement,popup:HTMLElement,
  name:(dict:number)=>string,color:(dict:number)=>string,open:(hit:Hit)=>void){
  const en=uiEnglish();
  const count=(n:number)=>en?`In ${n} ${n===1?'dictionary':'dictionaries'}`:
    `В ${n} ${n%10===1&&n%100!==11?'словаре':'словарях'}`;
  const hint=document.createElement('div'),list=document.createElement('div');
  const footer=document.createElement('div'),current=document.createElement('span');
  const reveal=document.createElement('button'),names=document.createElement('ul');
  // Keep the disclosure separate from the listbox. Options contain no nested controls.
  hint.className='hint';
  list.id='sug-list';list.setAttribute('role','listbox');
  list.setAttribute('aria-label',en?'Suggestions':'Подсказки');
  footer.className='sug-footer';
  names.id='sug-names';names.tabIndex=0;
  reveal.type='button';reveal.setAttribute('aria-controls',names.id);
  footer.append(current,reveal);
  popup.replaceChildren(hint,list,footer,names);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-label',en?'Dictionary search':'Поиск по словарям');
  const live=document.createElement('span');
  live.className='sug-announcement';live.setAttribute('role','status');
  live.setAttribute('aria-atomic','true');
  popup.after(live);
  let rows:Hit[]=[],index=-1;
  function collapse(){
    names.hidden=true;names.replaceChildren();
    reveal.setAttribute('aria-expanded','false');
    reveal.textContent=en?'All sources':'Все источники';
    reveal.setAttribute('aria-label',reveal.textContent+(rows[index]?' · '+rows[index].h:''));
  }
  function close(){
    rows=[];index=-1;
    popup.classList.remove('open');
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    live.textContent='';list.replaceChildren();current.textContent='';hint.textContent='';
    collapse();
  }
  close();
  function select(next:number){
    const row=list.children[next] as HTMLElement|undefined;
    if(!row)return;
    const prev=list.children[index];
    prev?.classList.remove('sel');prev?.setAttribute('aria-selected','false');
    index=next;collapse();
    row.classList.add('sel');row.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',row.id);
    current.textContent=(index+1)+'/'+rows.length+' · '+rows[index].h;
    names.setAttribute('aria-label',current.textContent+' · '+count(rows[index].dicts.length));
    const top=row.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientTop;
    if(top<0)list.scrollTop+=top;
    else if(top+row.offsetHeight>list.clientHeight)list.scrollTop+=top+row.offsetHeight-list.clientHeight;
  }
  function render(items:Hit[],query:string,message=''){
    close();
    rows=items;
    hint.textContent=message;hint.hidden=!message;
    list.hidden=footer.hidden=!rows.length;
    list.innerHTML=rows.map(({h,form,dicts},i)=>{
      const word=form?`${esc(h)} <span class="via">← ${esc(form)}</span>`:message?esc(h):highlight(h,query);
      const dots=dicts.slice(0,3).map(d=>`<i style="background:${color(d)}"></i>`).join('');
      return `<div id="sug-option-${i}" role="option" aria-selected="false" class="row" data-i="${i}"><span class="sug-word">${word}</span><span class="dots" aria-hidden="true">${dots}</span><span class="sug-count">${count(dicts.length)}</span></div>`;
    }).join('');
    popup.classList.add('open');list.scrollTop=0;
    input.setAttribute('aria-expanded',String(!!rows.length));
    live.textContent=[message,rows.length?(en?'Suggestions: ':'Подсказок: ')+rows.length:''].filter(Boolean).join(' ');
    select(0);
  }
  function toggleSources(){
    if(!names.hidden){collapse();return;}
    const hit=rows[index];
    if(!hit)return;
    for(const dict of hit.dicts){
      const item=document.createElement('li'),dot=document.createElement('i');
      dot.style.backgroundColor=color(dict);
      item.append(dot,name(dict));names.append(item);
    }
    names.hidden=false;names.scrollTop=0;
    reveal.setAttribute('aria-expanded','true');
    reveal.textContent=en?'Hide sources':'Скрыть список';
    reveal.setAttribute('aria-label',reveal.textContent+' · '+hit.h);
    selectVisible();
  }
  reveal.onclick=toggleSources;
  function selectVisible(){
    const row=list.children[index];
    if(row)list.scrollTop+=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
  }
  list.onmousedown=e=>{if((e.target as Element).closest('.row'))e.preventDefault();};
  list.onclick=e=>{
    const target=e.target as Element;
    const row=target.closest<HTMLElement>('.row');
    if(!row)return;
    const i=Number(row.dataset.i);
    if(!rows[i])return;
    // Touch users have no arrow keys to select a different row for the footer.
    // Give them the same disclosure via the count, keeping the word a single tap.
    if(target.closest('.sug-count,.dots')){
      if(i!==index)select(i);
      toggleSources();
    }else open(rows[i]);
  };
  return {close,render,get selected(){return rows[index];},get first(){return rows[0];},
    move:(delta:number)=>select(Math.max(0,Math.min(rows.length-1,index+delta)))};
}
