import { analyse, verbEvidence } from './client';
import { install, installed } from './package';
import { constructions, elision, reflexiveLemma, type Frame } from './constructions';
import { esc } from '../ui/render';
import { simple, compose, describe, type Row } from './conjugation';
import { formUsage, usageLabel } from './grammar';
import type { Analysis } from './fr';

const orders = [
  'Indicatif','Subjonctif','Conditionnel','Impératif','Infinitif','Participe','Gérondif',
];
const tenses = [
  'présent','passé composé','imparfait','plus-que-parfait','passé simple','passé antérieur',
  'futur simple','futur antérieur','passé','passé deuxième forme (littéraire)','composé',
];
function order(title: string) {
  const match=orders.findIndex(mood=>title.startsWith(mood));
  const tense=title.replace(/^[^ ·]+(?: · | )?/,'');
  return (match < 0 ? orders.length : match)*100 + Math.max(0,tenses.indexOf(tense));
}
function ordered(groups: Map<string,Row[]>) {
  return [...groups].sort(([a],[b])=>order(a)-order(b));
}
function table(groups: Map<string,Row[]>) {
  return ordered(groups).map(([title,rows])=>
    '<section><h4>'+esc(title)+'</h4><table>'+[...rows].sort((a,b)=>a.order-b.order).map(r=>
      '<tr'+(r.selected?' class="fr-match"':'')+'><td>'+esc(r.label)+'</td><td>'+esc(r.word)+'</td></tr>',
    ).join('')+'</table></section>',
  ).join('');
}

function tables(target: HTMLElement, groups: Map<string,Row[]>) {
  if (!groups.size) { target.textContent='Для этой конструкции не хватает подтверждённых форм.'; return; }
  const controls = document.createElement('div');
  controls.className='fr-tools';
  const filter=document.createElement('select');
  filter.setAttribute('aria-label','Раздел спряжения');
  filter.add(new Option('Все формы',''));
  for(const name of orders){
    if([...groups.keys()].some(title=>title.startsWith(name)))filter.add(new Option(name,name));
  }
  const copy=document.createElement('button');
  copy.type='button';
  copy.className='chip';
  copy.textContent='Копировать таблицы';
  const grid=document.createElement('div');
  grid.className='fr-grid';
  const visible=()=>new Map([...groups].filter(([title])=>title.startsWith(filter.value)));
  filter.onchange=()=>{grid.innerHTML=table(visible())};
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(ordered(visible()).map(([title,rows])=>
        [title,...[...rows].sort((a,b)=>a.order-b.order).map(r=>[r.label,r.word].filter(Boolean).join('\t'))].join('\n'),
      ).join('\n\n'));
      copy.textContent='Скопировано';
    } catch {copy.textContent='Не удалось скопировать';}
  };
  controls.append(filter,copy);
  grid.innerHTML=table(groups);
  target.replaceChildren(controls,grid);
}

function compoundPanel(analysis: Analysis, frame: Frame) {
  const section=document.createElement('details');
  section.innerHTML='<summary>Составные формы · '+esc(frame.title)+'</summary>';
  const content=document.createElement('div');
  const source=document.createElement('a');
  source.href=frame.source;
  source.textContent='Источник конструкции';
  source.target='_blank';
  source.rel='noopener noreferrer';
  if(frame.evidenceIds?.length)source.title='Lefff · '+[...new Set(frame.evidenceIds)].join(', ');
  section.append(source);
  let changed=0;
  let object=frame.directObject ? analysis.compound?.find(match=>match.auxiliary===frame.auxiliary && match.object)?.object : undefined;
  async function render() {
    const id=++changed;
    try {
      const groups=await compose(analysis,{...frame,object});
      if(id===changed)tables(content,groups);
    } catch(error) {
      if(id===changed)content.textContent=String(error);
    }
  }
  if(frame.directObject){
    const select=document.createElement('select');
    select.setAttribute('aria-label','Прямое дополнение перед причастием');
    select.add(new Option('Без предшествующего прямого дополнения',''));
    for (const [g,gender] of [['masculine','м. р.'],['feminine','ж. р.']]) {
      for (const [n,number] of [['singular','ед. ч.'],['plural','мн. ч.']]) {
        select.add(new Option('Прямое дополнение перед причастием · '+gender+', '+number,g+':'+n));
      }
    }
    if(object)select.value=object.join(':');
    select.onchange=()=>{
      object=select.value ? select.value.split(':') as Frame['object'] : undefined;
      void render();
    };
    section.append(select);
  }
  section.append(content);
  section.ontoggle=()=>{
    if(section.open && !content.childNodes.length)void render();
  };
  return section;
}

async function conjugation(analysis: Analysis) {
  const lemma=analysis.entry[0][0];
  const evidence=await verbEvidence(lemma);
  const reflexive=analysis.reflexive || evidence.tags.some(tag=>tag[6]==='p');
  const tail=analysis.tail || '';
  const container=document.createElement('details');
  container.className='fr-conj';
  container.innerHTML='<summary>Спряжение</summary>';
  const grid=document.createElement('div');
  const tag=evidence.tags.length===1 ? evidence.tags[0] : '';
  const group=lemma.endsWith('er') && tag.startsWith('v1') ? 1 : lemma.endsWith('ir') && tag.startsWith('v2') ? 2 : 0;
  if (lemma==='venir' || group){
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='chip';
    toggle.textContent='Основы и окончания · présent';
    toggle.setAttribute('aria-pressed','false');
    toggle.onclick=()=>{
      const on=toggle.getAttribute('aria-pressed')!=='true';
      tables(grid,simple(analysis,on,reflexive,group,tail));
      toggle.setAttribute('aria-pressed',String(on));
    };
    container.append(toggle);
  }
  if(reflexive && elision(lemma,lemma)===undefined) {
    grid.textContent='Для начального h нет проверенной пометы об элизии. Простая таблица возвратных форм недоступна.';
  } else tables(grid,simple(analysis,false,reflexive,group,tail));
  container.append(grid);
  const frames=constructions(analysis.entry,evidence,reflexive,tail);
  if(lemma==='sortir' && analysis.entry[1].some(form=>form[0]==='sortissant') &&
      analysis.entry[1].some(form=>form[0]==='sortant')) {
    container.insertAdjacentHTML('beforeend','<small>Morphalou объединяет sortir с причастиями sortant и sortissant в одной записи. Простые формы здесь могут относиться к разным значениям.</small>');
  }
  if (!frames.length) container.insertAdjacentHTML('beforeend','<p>Для этой конструкции нет подтверждённых данных о составных формах.</p>');
  for(const frame of frames){
    const section=compoundPanel(analysis,frame);
    if(analysis.compound?.some(match=>match.auxiliary===frame.auxiliary && match.reflexive===!!frame.reflexive)){
      container.open=true;
      section.open=true;
    }
    container.append(section);
  }
  if(analysis.entry[0][3]==='défectif') {
    container.insertAdjacentHTML('afterbegin','<p>Дефектный глагол. Употребляются не все формы.</p>');
  }
  return {container, heading:reflexive?reflexiveLemma(lemma)+(tail?' '+tail:''):lemma};
}

export function attachFrench(dialog:HTMLDialogElement,openLemma:(s:string)=>void) {
  const input=dialog.querySelector('input')!;
  const result=dialog.querySelector<HTMLElement>('.fr-result')!;
  const update=dialog.querySelector<HTMLButtonElement>('.fr-update')!;
  const status=dialog.querySelector<HTMLElement>('.fr-status')!;
  let sequence=0;
  async function setup() {
    update.disabled=true;
    try {
      await install((n,total)=>{status.textContent='Загрузка '+Math.round(n/total*100)+' %'});
      status.textContent='Пакет готов';
      if(dialog.open)await search();
    } catch(error) {
      status.textContent='Не удалось обновить пакет. '+String(error);
    } finally { update.disabled=false; }
  }
  async function search(){
    const id=++sequence, word=input.value.trim();
    if(!word) {result.replaceChildren();return;}
    try {
      const ready=await installed();
      if(id!==sequence)return;
      if(!ready){
        result.innerHTML='<button class="btn">Подключить французский пакет · 19,7 МБ</button>';
        const button=result.querySelector('button')!;
        button.onclick=async()=>{button.disabled=true;await setup();button.disabled=false};
        return;
      }
      result.textContent='Разбор…';
      const analyses=await analyse(word);
      const cards=[];
      for(const a of analyses){
        const lemma=a.entry[0];
        const conj=lemma[2]==='Verbe'?await conjugation(a):undefined;
        const card=document.createElement('section');
        const readings=new Set(a.matches.map(f=>[
          describe([f[3],f[5],f[6],f[4]==='-'?lemma[5]:f[4],f[2]]),
          usageLabel[formUsage(a.entry,f)],
        ].filter(Boolean).join(' · ')));
        for(const match of a.compound || []) {
          const info=describe([match.form[6],match.form[2]]);
          readings.add(match.label+(info?' · '+info:''));
        }
        card.innerHTML='<h3>'+esc(conj?.heading || lemma[0])+'</h3><p>'+
          esc([lemma[2],lemma[3],a.approximate?'приблизительное совпадение':''].filter(Boolean).join(' · '))+
          '</p>'+[...readings].filter(Boolean).map(s=>'<div class="fr-reading">'+esc(s)+'</div>').join('')+
          '<button class="chip">В словарях</button>';
        card.querySelector('button')!.onclick=()=>{dialog.close();openLemma(lemma[0]);};
        if(conj)card.append(conj.container);
        cards.push(card);
      }
      if(id!==sequence)return;
      result.replaceChildren(...cards);
      if(!cards.length)result.textContent='Нет подтверждённого разбора для этой формы в подключённом пакете.';
    } catch(error) {
      if(id===sequence) result.textContent='Не удалось открыть французский пакет. '+String(error);
    }
  }
  update.onclick=()=>{if(!update.disabled)void setup()};
  dialog.querySelector('form')!.onsubmit=e=>{e.preventDefault();void search()};
  dialog.querySelector<HTMLButtonElement>('.fr-close')!.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>sequence++);
  return (word:string)=>{input.value=word;dialog.showModal();input.focus();void search()};
}
