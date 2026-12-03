import { associations, government } from './client';
import { corpusPOS, describeSlot, practicalSlot, lefffPOS, lefffSource, predicate } from './valency';
import { esc } from '../ui/render';

export const governmentPOS = new Set(Object.keys(lefffPOS));
export const associationPOS = new Set(Object.keys(corpusPOS));
const corpusSource='https://universaldependencies.org/treebanks/fr_gsd/';
const corpusLicense='https://creativecommons.org/licenses/by-sa/4.0/';
const labels:Readonly<Record<string,string>> = {
  obj:'Глагол + прямое дополнение',
  amod:'Существительное + определение',
  nmod:'Предложная группа при существительном',
  'verb-iobj':'Косвенное дополнение глагола',
  'verb-obl:arg':'Предложный аргумент глагола',
  'verb-obl:mod':'Предложный модификатор глагола',
  'verb-obl':'Предложная группа при глаголе',
  'adj-iobj':'Косвенное дополнение прилагательного',
  'adj-obl:arg':'Предложный аргумент прилагательного',
  'adj-obl:mod':'Предложный модификатор прилагательного',
  'adj-obl':'Предложная группа при прилагательном',
  'adv-verb':'Наречие при глаголе',
  'adv-adj':'Наречие при прилагательном',
};
const partsOfSpeech:Readonly<Record<string,string>> = {VERB:'глагол', NOUN:'существительное', ADJ:'прилагательное', ADV:'наречие'};

export function dataSection(section:string, render:(element:HTMLElement)=>Promise<void>) {
  const element=document.createElement('div');
  element.dataset.profileSection=section;
  element.className='fr-evidence';
  return {
    element,
    load() {
      if (element.childNodes.length) return;
      element.textContent='Чтение пакета…';
      void render(element).catch((error:unknown)=>{
        element.textContent='Не удалось прочитать данные. '+String(error);
      });
    },
  };
}
function source(url:string, label:string) {
  return '<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
}
export async function showGovernment(element:HTMLElement, lemma:string, pos:string) {
  const rows=await government(lemma,pos);
  if (!rows) {
    element.textContent='Обновите французский пакет, чтобы открыть управление.';
    return;
  }
  const groups=new Map<string,{title:string; pattern:string; evidence:string[]}>();
  for (const row of rows) {
    const [id,paradigm,voice,raw]=row;
    const frame=predicate(row);
    if (!frame.slots.length && !frame.head) continue;
    const head=(frame.head || lemma).replaceAll('_',' ');
    const title=(frame.lightVerb ? frame.lightVerb+' ' : frame.middle ? 'se · ' : '')+head;
    const complements=frame.slots.filter(slot=>slot.role!=='Suj');
    const subject=frame.slots.filter(slot=>slot.role==='Suj');
    const pattern=complements.map(slot=>practicalSlot(slot,frame.lightVerb ? frame.lightVerb+' '+head : head,pos==='Verbe' || !!frame.lightVerb)).map(slot=>
      '<li><b>'+esc(slot.role)+'</b>'+ (slot.choices.length ? slot.choices.map(([example,explanation])=>
        '<div class="fr-pattern"><span lang="fr">'+esc(example)+'</span><small>'+esc(explanation)+'</small></div>').join('') :
        '<small>Специальная конструкция — см. подробности.</small>')+'</li>').join('');
    const technical=complements.map(describeSlot).map(slot=>'<li>'+esc(slot.role+' · '+slot.choices.join(' / '))+'</li>').join('');
    const subjectLine=subject.map(describeSlot).map(slot=>esc(slot.choices.join(' / '))).join(' · ');
    const key=[title,pattern,technical,subjectLine,frame.impersonal,frame.middle].join('|');
    let group=groups.get(key);
    if (!group) {
      group={title,pattern:(frame.impersonal?'<p class="fr-note">Безличное употребление</p>':'')+
        (pattern?'<ul class="fr-valency">'+pattern+'</ul>':'<p class="fr-note">В этой конструкции дополнения не указаны.</p>')+
        '<details class="fr-technical"><summary>Грамматические подробности</summary>'+
        (technical?'<ul>'+technical+'</ul>':'')+
        (subjectLine?'<p class="fr-note fr-frame-subject">Подлежащее: '+subjectLine+'</p>':'')+'</details>',evidence:[]};
      groups.set(key,group);
    }
    group.evidence.push([id,paradigm,voice,raw].join('\t'));
  }
  if (!groups.size) {
    element.innerHTML='<p class="fr-note">Для этой части речи в '+source(lefffSource,'Lefff')+' нет данных об управлении.</p>';
    return;
  }
  element.innerHTML='<p class="fr-note">Как употребляется слово: схемы дополнений по '+source(lefffSource,'Lefff 3.4')+
    '. Это модели конструкций, а не цитаты. Варианты внутри группы альтернативны; обязательность дополнений не установлена.</p>'+
    ([...groups.values()].sort((a,b)=>Number(b.pattern.includes('fr-pattern'))-Number(a.pattern.includes('fr-pattern'))).map(({title,pattern,evidence})=>
      '<section class="card fr-evidence-card"><h4 class="fr-evidence-heading" lang="fr"><span class="dot" aria-hidden="true"></span>'+esc(title)+'</h4>'+pattern+
      '<details><summary>Исходные записи Lefff ('+evidence.length+')</summary>'+
      evidence.map(raw=>'<pre lang="fr">'+esc(raw)+'</pre>').join('')+'</details></section>').join('') ||
      '<p class="fr-note">В выбранных данных Lefff нет лексических рамок для этой леммы и части речи.</p>');
}

export async function showAssociations(element:HTMLElement, lemma:string, pos:string, open:(word:string)=>void) {
  const found=await associations(lemma,pos);
  if (!found) {
    element.textContent='Обновите французский пакет, чтобы открыть сочетаемость.';
    return;
  }
  const pairs=found;
  element.innerHTML='<p class="fr-note">Синтаксические связи, наблюдавшиеся в '+source(corpusSource,'UD French GSD r2.18')+
    ' · '+source(corpusLicense,'CC BY-SA 4.0')+'. Числа показывают вхождения в этом корпусе. Устойчивость сочетания требует отдельной проверки.</p>';
  if (!pairs.length) {
    element.insertAdjacentHTML('beforeend','<p class="fr-note">В выбранных связях корпуса для этой леммы и части речи совпадений нет.</p>');
    return;
  }
  const results=document.createElement('div');
  const toggle=document.createElement('input');
  toggle.type='checkbox';
  const label=document.createElement('label');
  label.className='fr-singletons';
  label.append(toggle,' Показывать единичные наблюдения');
  if (pairs.some(pair=>pair.count===1)) element.append(label);
  element.append(results);
  function wordButton(key:string) {
    const [pos,word]=[key.slice(0,key.indexOf(':')),key.slice(key.indexOf(':')+1)];
    const button=document.createElement('button');
    button.type='button';
    button.className='fr-word';
    button.lang='fr';
    button.textContent=word;
    button.title=partsOfSpeech[pos];
    button.setAttribute('aria-label',word+' · '+partsOfSpeech[pos]+' · открыть в словарях');
    button.onclick=()=>open(word);
    return button;
  }
  function render() {
    results.replaceChildren();
    const groups=new Map<string,typeof pairs>();
    for (const pair of pairs) {
      if (pair.count<2 && !toggle.checked) continue;
      const group=groups.get(pair.kind) || [];
      group.push(pair);
      groups.set(pair.kind,group);
    }
    if (!groups.size) {
      results.innerHTML='<p class="fr-note">Повторных наблюдений нет. Можно показать единичные.</p>';
      return;
    }
    for (const [kind,group] of groups) {
      const card=document.createElement('section');
      card.className='card fr-evidence-card';
      const heading=document.createElement('h4');
      heading.className='fr-evidence-heading';
      const dot=document.createElement('span');
      dot.className='dot';
      dot.setAttribute('aria-hidden','true');
      heading.append(dot,labels[kind] || kind);
      const list=document.createElement('ul');
      list.className='fr-associations';
      for (const pair of group) {
        const [split,id,example]=pair.example;
        const row=document.createElement('li');
        const words=document.createElement('div');
        words.className='fr-pair';
        words.append(wordButton(pair.head), pair.prep ? ' '+pair.prep+' ' : ' · ', wordButton(pair.dependent));
        const count=document.createElement('span');
        count.className='fr-note';
        count.textContent=pair.count===1 ? '1 · единичное наблюдение' : String(pair.count);
        const details=document.createElement('details');
        details.innerHTML='<summary>Пример из корпуса</summary><blockquote lang="fr">'+esc(example)+
          '</blockquote><small>UD French GSD r2.18 · '+esc(split)+' · '+esc(id)+'</small>';
        row.append(words,count,details);
        list.append(row);
      }
      card.append(heading,list);
      results.append(card);
    }
  }
  toggle.onchange=render;
  render();
}
