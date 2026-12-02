import { analyse, verbTags } from "./client";
import { install, installed, } from './fr';
import { esc } from '../ui/render';

import {simple,compose,frames,describe,type Row} from './conjugation';
function table(groups: Map<string,Row[]>) {
  return [...groups].sort((a,b)=>Number(b[1].some(r=>r.selected))-Number(a[1].some(r=>r.selected))).map(([title,rows])=>'<section><h4>'+esc(title)+'</h4><table>'+rows.sort((a,b)=>a.order-b.order).map(r=>'<tr'+(r.selected?' class="fr-match"':'')+'><td>'+esc(r.label)+'</td><td>'+esc(r.word)+'</td></tr>').join('')+'</table></section>').join('');
}
export function attachFrench(dialog:HTMLDialogElement,openLemma:(s:string)=>void) {
  const input=dialog.querySelector('input')!, result=dialog.querySelector<HTMLElement>('.fr-result')!;
  let sequence=0;
  async function search(){
    const id=++sequence, word=input.value.trim();
    if(!word) {result.replaceChildren();return;}
    try {
      if(!await installed()){
        if(id!==sequence)return;
        result.innerHTML='<button class="btn">Подключить французский пакет · 19,6 МБ</button>';
        const button=result.querySelector('button')!;
        button.onclick=async()=>{button.disabled=true;try{await install((n,total)=>button.textContent='Загрузка '+Math.round(n/total*100)+' %');await search();}catch(e){button.disabled=false;button.textContent='Повторить загрузку · '+String(e)}};
        return;
      }
      if(id!==sequence)return;
      result.textContent='Разбор…';
      const analyses=await analyse(word);
      if(id!==sequence)return;
      result.replaceChildren();
      if(!analyses.length)result.textContent='В Morphalou нет разбора для этой формы.';
      for(const a of analyses){
        const lemma=a.entry[0], verb=lemma[2]==='Verbe';
        const card=document.createElement('section');
        const readings=[...new Set(a.matches.map(f=>describe([f[3],f[5],f[6],f[4]==='-'?lemma[5]:f[4],f[2]])))];
        card.innerHTML='<h3>'+esc(lemma[0]==='avérer' && /^s['’]/i.test(word)?'s’avérer':lemma[0])+'</h3><p>'+esc([lemma[2],lemma[3],a.approximate?'приблизительное совпадение':'',a.prefix?'разбор выделенной части формы':''].filter(Boolean).join(' · '))+'</p>'+readings.map(s=>'<div>'+esc(s)+'</div>').join('')+'<button class="chip">В словарях</button>';
        card.querySelector('button')!.onclick=()=>{dialog.close();openLemma(lemma[0]);};
        if(verb){
          let tags=await verbTags(lemma[0]);
          if(id!==sequence)return;
          if(lemma[0]==='sortir'){
            const hasRegular=a.entry[1].some(f=>f[0]==='sortissent');
            const hasIrregular=a.entry[1].some(f=>f[0]==='sortent');
            if(hasRegular!==hasIrregular)tags=tags.filter(t=>t.startsWith(hasRegular?'v2':'v3'));
          }
          const constructions=frames(lemma[0],tags);
          const details=document.createElement('details');
          details.innerHTML='<summary>Спряжение</summary><div class="fr-grid"></div>';
          const grid=details.querySelector<HTMLElement>('.fr-grid')!;
          const reflexive = /^s['’]|^se /i.test(word) && tags.some(t=>['p','q','e'].includes(t[6])) || tags.some(t=>t[6]==='p');
          grid.innerHTML=table(simple(a,false,reflexive));
          if(lemma[0]==='venir'){
            const toggle=document.createElement('button');toggle.className='chip';toggle.textContent='Основы и окончания · présent';let on=false;
            toggle.onclick=()=>{on=!on;grid.innerHTML=table(simple(a,on,reflexive));toggle.setAttribute('aria-pressed',String(on))};details.insertBefore(toggle,grid);
          }
          for(const frame of constructions){
            const extra=document.createElement('details');extra.innerHTML='<summary>Составные формы · '+esc(frame.title)+'</summary><div class="fr-grid"></div>';
            extra.ontoggle=async()=>{if(extra.open)try{extra.lastElementChild!.innerHTML=table(await compose(a,frame))}catch(e){extra.lastElementChild!.textContent=String(e)}};
            details.append(extra);
          }
          {
            const manual=document.createElement('details');
            manual.innerHTML='<summary>Составные формы по заданной конструкции</summary><p>Укажите конструкцию своего примера. Для предшествующего прямого дополнения выберите его род и число.</p><label>Конструкция <select><option value="">Выбрать…</option><option value="avoir">avoir, без предшествующего прямого дополнения</option><option value="masculine:singular">avoir · COD перед глаголом, м. р., ед. ч.</option><option value="feminine:singular">avoir · COD перед глаголом, ж. р., ед. ч.</option><option value="masculine:plural">avoir · COD перед глаголом, м. р., мн. ч.</option><option value="feminine:plural">avoir · COD перед глаголом, ж. р., мн. ч.</option><option value="être">être, согласование с подлежащим</option></select></label><div class="fr-grid"></div>';
            const select=manual.querySelector('select')!;
            select.onchange=async()=>{
              const auxiliary=select.value;
              manual.lastElementChild!.replaceChildren();
              if(!auxiliary)return;
              try{
                const object=auxiliary.includes(':')?auxiliary.split(':') as [string,string]:undefined;
                const html=table(await compose(a,{auxiliary:object?'avoir':auxiliary,title:'',agreement:auxiliary==='être'?'subject':'none',object}));
                if(select.value===auxiliary)manual.lastElementChild!.innerHTML=html;
              }catch(e){manual.lastElementChild!.textContent=String(e)}
            };
            details.append(manual);
          }
          card.append(details);
        }
        result.append(card);
      }
    } catch(e){if(id===sequence) result.textContent='Не удалось открыть французский пакет. '+String(e)}
  }
  dialog.querySelector('form')!.onsubmit=e=>{e.preventDefault();void search()};
  dialog.querySelector<HTMLButtonElement>('.fr-close')!.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>sequence++);
  return (word:string)=>{input.value=word;dialog.showModal();input.focus();void search()};
}
