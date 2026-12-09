import {tr} from '../ui/locale';
import type {EnglishAnalysis} from './en';
import {conjugateEnglish,englishSubjects,englishTenses,formChoices,type EnglishMood,type EnglishVoice,type FormChoices} from './en-conjugation';

function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
 const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;
}
export function englishConjugation(a:EnglishAnalysis){
 const panel=el('details','','de-paradigm en-conjugation');panel.append(el('summary',tr('Времена и конструкции · грамматический генератор')));
 const content=el('div','','en-conjugation-content');panel.append(content);
 // Lazy UI: don't create 16 tense tables for every homonym until requested.
 panel.addEventListener('toggle',()=>{if(!panel.open||content.childElementCount)return;
  let mode:EnglishMood='positive',voice:EnglishVoice='active';
  const chosen:FormChoices={};
  const controls=el('div','','en-conjugation-controls'),tables=el('div','','en-tense-grid');
  function select<T extends string>(label:string,options:[T,string][],change:(v:T)=>void){
   const wrapper=el('label',label+' '),s=el('select');
   for(const [value,title] of options){const o=el('option',title);o.value=value;s.append(o);}
   s.onchange=()=>{change(s.value as T);render();};wrapper.append(s);controls.append(wrapper);return s;
  }
  select<EnglishMood>(tr('Форма'),[['positive',tr('Утверждение')],['negative',tr('Отрицание')],['question',tr('Вопрос')]],v=>mode=v).className='en-tense-mood';
  if(a.lemma!=='be')select<EnglishVoice>(tr('Залог'),[['active',tr('Действительный')],['passive',tr('Страдательный (если допустим)')]],v=>voice=v).className='en-tense-voice';
  const labels:Record<string,string>={BASE:tr('Основа'),'3SG':tr('3-е лицо'),PST:'Past',PP:'Past Participle',ING:'-ing'};
  for(const [tag,forms] of Object.entries(formChoices(a)))if(forms.length>1)select(labels[tag],forms.map(f=>[f,f]),v=>chosen[tag]=v).dataset.formTag=tag;
  const explanation=el('p',tr('Формы построены грамматическими правилами на основе доступных словоформ. Это не цитаты из корпуса. Выбирай согласованные варианты по значению (например lay / lain или lied / lied). Пассив зависит от переходности и значения; некоторые конструкции редки или неестественны, особенно у глаголов состояния.'),'fr-note');
  const passiveNote=el('p',tr('Редкие пассивные конструкции Future / Conditional Continuous и Perfect Continuous не генерируются.'),'fr-note');passiveNote.hidden=true;
  function render(){
   passiveNote.hidden=voice!=='passive';tables.replaceChildren();
   for(const t of englishTenses){
    const values=englishSubjects.map(s=>conjugateEnglish(a,t,s,mode,voice,chosen));
    if(values.every(v=>!v))continue;
    const box=el('section','','en-tense'),h=el('h4',t.label),table=el('table','','de-table');table.dataset.tense=t.id;table.setAttribute('aria-label',t.label);
    const body=el('tbody');table.append(body);
    englishSubjects.forEach((s,i)=>{const tr=el('tr'),th=el('th',s.label),td=el('td',values[i]||'—');th.scope='row';td.lang='en';tr.append(th,td);body.append(tr);});
    box.append(h,table);tables.append(box);
   }
   if(!tables.childElementCount)tables.append(el('p',tr('Недостаточно исходных словоформ для генерации.'),'fr-note'));
  }
  content.append(controls,explanation,passiveNote,tables);render();
 });
 return panel;
}
