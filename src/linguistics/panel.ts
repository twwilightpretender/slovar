import { analyse, verbEvidence } from './client';
import { install, installed } from './package';
import { constructions, elision, reflexiveLemma, type Frame } from './constructions';
import { esc } from '../ui/render';
import { simple, compose, describe, type Row } from './conjugation';
import { formUsage, usageLabel, person } from './grammar';
import { profileShell } from './profile-shell';
import './profile.css';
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
function formMarkup(word: string) {
  const match=word.match(/^(.+)·([\p{L}]+)$/u);
  return match ? esc(match[1])+'<span class="fr-division">·</span><strong class="fr-ending">'+esc(match[2])+'</strong>' : esc(word);
}

function table(groups: Map<string,Row[]>) {
  return ordered(groups).map(([title,rows])=>{
    const [mood,tense]=title.split(' · ');
    const heading='<b>'+esc(tense || mood)+'</b>';
    return '<section class="fr-tense"><h4>'+heading+'</h4><table aria-label="'+esc(title)+'"><tbody>'+
      [...rows].sort((a,b)=>a.order-b.order).map(r=>
        '<tr'+(r.selected?' class="fr-match"':'')+'><th scope="row">'+esc(r.label)+'</th><td lang="fr">'+formMarkup(r.word)+'</td></tr>',
      ).join('')+'</tbody></table></section>';
  }).join('');
}

function choice(label: string, values: readonly string[], selected: string, onSelect: (value: string)=>void) {
  const group=document.createElement('div');
  group.className='fr-choice';
  group.setAttribute('role','group');
  group.setAttribute('aria-label',label);
  const buttons=values.map(value=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=value;
    button.setAttribute('aria-pressed',String(value===selected));
    button.onclick=()=>{
      for(const other of buttons)other.setAttribute('aria-pressed',String(other===button));
      onSelect(value);
    };
    return button;
  });
  group.append(...buttons);
  return group;
}

function tables(target: HTMLElement, groups: Map<string,Row[]>) {
  if (!groups.size) { target.textContent='Для этой конструкции не хватает подтверждённых форм.'; return; }
  const controls=document.createElement('div');
  controls.className='fr-tools';
  const all='Все';
  let filter=target.dataset.mood || all;
  const moods=[all,...orders.filter(name=>[...groups.keys()].some(title=>title.startsWith(name)))];
  if(!moods.includes(filter))filter=all;
  const grid=document.createElement('div');
  grid.className='fr-moods';
  const visible=()=>new Map([...groups].filter(([title])=>filter===all || title.startsWith(filter)));
  const collapsed=new Set<string>();
  function renderMoods() {
    grid.replaceChildren(...orders.filter(mood=>[...visible().keys()].some(title=>title.startsWith(mood))).map(mood=>{
      const card=document.createElement('details');
      card.className='card fr-mood';
      card.open=!collapsed.has(mood);
      card.innerHTML='<summary><span class="dot" aria-hidden="true"></span><b lang="fr">'+esc(mood)+'</b><svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="fr-grid">'+table(new Map([...visible()].filter(([title])=>title.startsWith(mood))))+'</div>';
      card.ontoggle=()=>{if(card.open)collapsed.delete(mood);else collapsed.add(mood)};
      return card;
    }));
  }

  const filters=choice('Наклонение',moods,filter,value=>{
    filter=value;
    target.dataset.mood=value;
    renderMoods();
  });
  const copy=document.createElement('button');
  copy.type='button';
  copy.className='fr-action fr-copy';
  copy.textContent='Копировать таблицы';
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(ordered(visible()).map(([title,rows])=>
        [title,...[...rows].sort((a,b)=>a.order-b.order).map(r=>[r.label,r.word].filter(Boolean).join('\t'))].join('\n'),
      ).join('\n\n'));
      copy.textContent='Скопировано';
    } catch {copy.textContent='Не удалось скопировать';}
  };
  controls.append(filters,copy);
  renderMoods();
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
  const container=document.createElement('div');
  container.className='fr-conj';
  container.dataset.profileSection='conjugation';
  const simpleView=document.createElement('div');
  const compoundView=document.createElement('div');
  compoundView.className='fr-compounds';
  const grid=document.createElement('div');
  const tag=evidence.tags.length===1 ? evidence.tags[0] : '';
  const group=lemma.endsWith('er') && tag.startsWith('v1') ? 1 : lemma.endsWith('ir') && tag.startsWith('v2') ? 2 : 0;
  if (lemma==='venir' || group) {
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='fr-action fr-segments';
    toggle.textContent='Основы и окончания';
    toggle.setAttribute('aria-pressed','false');
    toggle.onclick=()=>{
      const on=toggle.getAttribute('aria-pressed')!=='true';
      tables(grid,simple(analysis,on,reflexive,group,tail));
      toggle.setAttribute('aria-pressed',String(on));
    };
    simpleView.append(toggle);
  }
  if (reflexive && elision(lemma,lemma)===undefined) {
    grid.textContent='Для начального h нет проверенной пометы об элизии. Простая таблица возвратных форм недоступна.';
  } else tables(grid,simple(analysis,false,reflexive,group,tail));
  simpleView.append(grid);
  const frames=constructions(analysis.entry,evidence,reflexive,tail);
  if (lemma==='sortir' && analysis.entry[1].some(form=>form[0]==='sortissant') &&
      analysis.entry[1].some(form=>form[0]==='sortant')) {
    simpleView.insertAdjacentHTML('beforeend','<small>Morphalou объединяет sortir с причастиями sortant и sortissant в одной записи. Простые формы здесь могут относиться к разным значениям.</small>');
  }
  for (const frame of frames) {
    const section=compoundPanel(analysis,frame);
    if (frames.length===1 || analysis.compound?.some(match=>match.auxiliary===frame.auxiliary && match.reflexive===!!frame.reflexive)) section.open=true;
    compoundView.append(section);
  }
  if (analysis.entry[0][3]==='défectif') {
    container.insertAdjacentHTML('beforeend','<p class="fr-note">Дефектный глагол. Употребляются не все формы.</p>');
  }
  if (frames.length) {
    const types=['Простые формы','Составные формы'];
    function selectType(value: string) {
      simpleView.hidden=value!==types[0];
      compoundView.hidden=!simpleView.hidden;
    }
    const selected=analysis.compound?.length ? types[1] : types[0];
    container.append(choice('Тип формы',types,selected,selectType));
    selectType(selected);
  } else {
    compoundView.hidden=true;
    compoundView.textContent='';
    simpleView.insertAdjacentHTML('beforeend','<p class="fr-note">Для этой конструкции нет подтверждённых данных о составных формах.</p>');
  }
  container.append(simpleView,compoundView);
  return {container, heading:reflexive?reflexiveLemma(lemma)+(tail?' '+tail:''):lemma};
}

interface Reading { title:string; traits:string; example?:string }
const subjectWords=['je','tu','il','nous','vous','ils'];

function readingList(analysis: Analysis): Reading[] {
  const lemma=analysis.entry[0];
  const readings=new Map<string,Reading>();
  for (const form of analysis.matches) {
    const title=describe([form[3],form[5]]) || lemma[2];
    const traits=[describe([form[6],form[4]==='-'?lemma[5]:form[4],form[2]]),usageLabel[formUsage(analysis.entry,form)]].filter(Boolean).join(' · ');
    const subject=subjectWords[person(form)];
    let example=form[0];
    if (subject && !analysis.reflexive && !analysis.prefix && ['indicative','subjunctive','conditional'].includes(form[3])) {
      const prefix=form[3]==='subjunctive' ? (/^i/.test(subject) ? 'qu’' : 'que ') : '';
      example=prefix+(subject==='je' && elision(example,lemma[0])===true ? 'j’' : subject+' ')+example;
    }
    readings.set([title,traits,example].join('|'),{title,traits,example});
  }
  for (const match of analysis.compound || []) {
    const traits=describe([match.form[6],match.form[2]]);
    readings.set(match.label+'|'+traits,{title:match.label,traits});
  }
  return [...readings.values()];
}

const profileSections = [
  {id:'morphology',label:'Морфология'},
  {id:'conjugation',label:'Спряжение'},
] as const;
type Section = typeof profileSections[number]['id'];

export function attachFrench(panel: HTMLElement, trigger: HTMLButtonElement, openLemma:(lemma:string,query:string)=>void) {
  const input=panel.querySelector('input')!;
  const result=panel.querySelector<HTMLElement>('.fr-result')!;
  const navigation=panel.querySelector<HTMLElement>('.fr-sections')!;
  const live=panel.querySelector<HTMLElement>('.fr-live')!;
  const content=panel.querySelector<HTMLElement>('.fr-content')!;
  const update=panel.querySelector<HTMLButtonElement>('.fr-update')!;
  const status=panel.querySelector<HTMLElement>('.fr-status')!;
  let sequence=0;
  let section: Section='morphology';
  let dictionaryWord='';
  let completedWord='';
  const shell=profileShell(panel,trigger,()=>sequence++);
  function selectSection(next: Section) {
    section=next;
    for (const button of navigation.querySelectorAll<HTMLButtonElement>('button')) {
      button.setAttribute('aria-pressed',String(button.dataset.section===section));
    }
    for (const block of result.querySelectorAll<HTMLElement>('[data-profile-section]')) {
      block.hidden=block.dataset.profileSection!==section;
    }
    for (const article of result.querySelectorAll<HTMLElement>(':scope > section')) {
      article.hidden=section!=='morphology' && !article.querySelector('[data-profile-section="'+section+'"]');
    }
    content.scrollTop=0;
  }
  function navigationFor(active: Section) {
    const available=profileSections.filter(item=>result.querySelector('[data-profile-section="'+item.id+'"]'));
    const controls=available.map(item=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.section=item.id;
      button.textContent=item.label;
      button.onclick=()=>selectSection(item.id);
      return button;
    });
    navigation.replaceChildren(...controls);
    navigation.hidden=controls.length===0;
    selectSection(available.some(item=>item.id===active)?active:'morphology');
  }
  function message(text: string) {
    result.innerHTML='<p class="fr-message">'+esc(text)+'</p>';
    live.textContent=text;
    navigationFor('morphology');
  }
  async function setup() {
    update.disabled=true;
    try {
      await install((n,total)=>{status.textContent='Загрузка '+Math.round(n/total*100)+' %'});
      status.textContent='Пакет готов';
      if(shell.visible)await search(section);
    } catch(error) {
      status.textContent='Не удалось обновить пакет. '+String(error);
    } finally { update.disabled=false; }
  }
  async function search(target: Section) {
    const id=++sequence, word=input.value.trim();
    completedWord='';
    if(!word) {message('Введи французское слово или словоформу.');return;}
    try {
      const ready=await installed();
      if(id!==sequence)return;
      if(!ready) {
        result.innerHTML='<div class="fr-install"><h3>Французский пакет</h3><p>После загрузки разбор и спряжение доступны без интернета.</p><button class="btn">Подключить пакет · 19,7 МБ</button></div>';
        navigationFor('morphology');
        const button=result.querySelector('button')!;
        button.onclick=async()=>{button.disabled=true;await setup();button.disabled=false};
        return;
      }
      message('Разбор…');
      const analyses=await analyse(word);
      const cards=[];
      for(const analysis of analyses) {
        const lemma=analysis.entry[0];
        const conj=lemma[2]==='Verbe'?await conjugation(analysis):undefined;
        const card=document.createElement('section');
        card.className='fr-entry';
        const readings=readingList(analysis);
        card.innerHTML='<header class="fr-entry-header"><div><h3 lang="fr">'+esc(conj?.heading || lemma[0])+'</h3><p lang="fr">'+
          esc([lemma[2].toLocaleLowerCase('fr'),lemma[3]].filter(Boolean).join(' · '))+'</p></div>'+
          '<button type="button" class="fr-action">В словарях</button></header>'+
          (analysis.approximate?'<p class="fr-approx">Приблизительное совпадение</p>':'')+
          '<div class="fr-morph" data-profile-section="morphology">'+
          (readings.length?'<p class="fr-query-label">Форма <span lang="fr">'+esc(word)+'</span></p>':'')+
          '<ul class="fr-readings">'+readings.map(reading=>'<li class="fr-reading"><div><strong>'+esc(reading.title)+'</strong>'+
             (reading.traits?'<small>'+esc(reading.traits)+'</small>':'')+'</div>'+
             (reading.example?'<span class="fr-example" lang="fr">'+esc(reading.example)+'</span>':'')+'</li>').join('')+'</ul></div>';
        card.querySelector('button')!.onclick=()=>{
          if(shell.overlay)shell.hide(false);
          openLemma(lemma[0],word);
        };
        if(conj)card.append(conj.container);
        cards.push(card);
      }
      if(id!==sequence)return;
      if(!cards.length) {message('Нет подтверждённого разбора для этой формы.');return;}
      completedWord=word;
      result.replaceChildren(...cards);
      live.textContent='Разбор готов';
      navigationFor(analyses.some(item=>item.compound?.length) ? 'conjugation' : target);
    } catch(error) {
      if(id===sequence)message('Не удалось открыть французский пакет. '+String(error));
    }
  }
  update.onclick=()=>{if(!update.disabled)void setup()};
  panel.querySelector('form')!.onsubmit=event=>{event.preventDefault();void search(section)};
  return {
    toggle(word: string) {
      if(shell.visible) {shell.hide();return;}
      shell.open();
      const next=word && word!==dictionaryWord ? word : input.value || word;
      dictionaryWord=word;
      input.value=next;
      if(shell.overlay && next)panel.querySelector<HTMLElement>('#fr-title')?.focus({preventScroll:true});
      else input.focus({preventScroll:true});
      if(next.trim()!==completedWord || !completedWord)void search('morphology');
    },
    follow(word: string) {
      if(!shell.visible || !word) return;
      dictionaryWord=word;
      if(input.value.trim()===word) return;
      input.value=word;
      void search('morphology');
    },
  };
}
