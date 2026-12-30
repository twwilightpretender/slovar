import {packageProgress,tr,uiEnglish} from '../ui/locale';
import {attachTableaux,type TableauLookup} from '../ui/robert-tableaux';
import {showEnglishLexical,type EnglishLexSection,type UsageLookup} from './en-lex-panel';
import { analyseLanguage, verbEvidence,deLexicon } from './client';
import { languages,isProfileLanguage,profileLanguages,type ProfileLanguage } from './languages';
import { languagePackages } from './language-modules';
import { englishCard } from './en-panel';
import { englishPackage } from './en-package';
import {classicalPanel,scopeDescription} from './classics-panel';
import { showGermanSynonyms,showGermanCollocations,showGermanCompound } from './de-lexicon-panel';
import { germanCard } from './de-panel';
import { constructions, elision, reflexiveLemma, reflexiveUses, type Frame } from './constructions';
import { esc } from '../ui/render';
import { simple, compose, describe, type Mode, type Row } from './conjugation';
import { formUsage, usageLabel, person } from './grammar';
import { profileShell } from './profile-shell';
import { associationPOS, dataSection, governmentPOS, showAssociations, showGovernment } from './profile-data';
import { showSynonyms } from './profile-synonyms';
import { localThesauri, type LocalThesaurusResult } from '../ui/thesaurus';
import type { ThematicLookup } from '../ui/thematic-mentions';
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
  const match=word.match(/^(.+)·([\p{L}]+)(.*)$/u);
  return match ? esc(match[1])+'<span class="fr-division">·</span><strong class="fr-ending">'+esc(match[2])+'</strong>'+esc(match[3]) : esc(word);
}

function table(groups: Map<string,Row[]>, phonetics:boolean) {
  return ordered(groups).map(([title,rows])=>{
    const [mood,tense]=title.split(' · ');
    const heading='<b>'+esc(tense || mood)+'</b>';
    return '<section class="fr-tense"><h4>'+heading+'</h4><table aria-label="'+esc(title)+'"><tbody>'+
      [...rows].sort((a,b)=>a.order-b.order).map(r=>
        '<tr'+(r.selected?' class="fr-match"':'')+'><th scope="row">'+esc(r.label)+'</th><td lang="fr">'+formMarkup(r.word)+
        (phonetics && r.phonetic ? '<small class="fr-phonetic">'+esc(r.phonetic.join(' · '))+'</small>' : '')+'</td></tr>',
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
    button.textContent=value==='Все'?tr('Все'):value;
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

function tables(target: HTMLElement, groups: Map<string,Row[]>, phonetics = false) {
  if (!groups.size) { target.textContent=tr('Для этой конструкции не хватает подтверждённых форм.'); return; }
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
      card.innerHTML='<summary><span class="dot" aria-hidden="true"></span><b lang="fr">'+esc(mood)+'</b><svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="fr-grid">'+table(new Map([...visible()].filter(([title])=>title.startsWith(mood))),phonetics)+'</div>';
      card.ontoggle=()=>{if(card.open)collapsed.delete(mood);else collapsed.add(mood)};
      return card;
    }));
  }

  const filters=choice(tr('Наклонение'),moods,filter,value=>{
    filter=value;
    target.dataset.mood=value;
    renderMoods();
  });
  const copy=document.createElement('button');
  copy.type='button';
  copy.className='fr-action fr-copy';
  copy.textContent=tr('Копировать таблицы');
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(ordered(visible()).map(([title,rows])=>
        [title,...[...rows].sort((a,b)=>a.order-b.order).map(r=>[r.label,r.word].filter(Boolean).join('\t'))].join('\n'),
      ).join('\n\n'));
      copy.textContent=tr('Скопировано');
    } catch {copy.textContent=tr('Не удалось скопировать');}
  };
  controls.append(filters,copy);
  renderMoods();
  target.replaceChildren(controls,grid);
}

function compoundPanel(analysis: Analysis, frame: Frame, mode:()=>Mode) {
  const section=document.createElement('details');
  section.innerHTML='<summary>'+tr('Составные формы · ')+esc(frame.title)+'</summary>';
  const content=document.createElement('div');
  const source=document.createElement('a');
  source.href=frame.source;
  source.textContent=tr('Источник конструкции');
  source.target='_blank';
  source.rel='noopener noreferrer';
  section.append(source);
  if(frame.evidenceIds?.length || frame.tags?.length) {
    const evidence=document.createElement('details');
    evidence.className='fr-construction-evidence';
    evidence.innerHTML='<summary>'+tr('Пометы источников')+'</summary>'+
      (frame.tags?.length?'<p>Grammalecte · '+esc(frame.tags.join(', '))+'</p>':'')+
      (frame.evidenceIds?.length?'<p>Lefff · '+esc([...new Set(frame.evidenceIds)].join(', '))+'</p>':'');
    section.append(evidence);
  }
  if(frame.agreement==='shared') {
    section.insertAdjacentHTML('beforeend','<p class="fr-note">'+tr('Показана только общая для вариантов согласования форма причастия. Условия согласования для этой записи требуют проверки.')+'</p>');
  }
  let changed=0;
  let object=frame.directObject ? analysis.compound?.find(match=>match.scenario===frame.title && match.object)?.object : undefined;
  let rendered:Mode|undefined;
  async function render() {
    const id=++changed;
    rendered=mode();
    try {
      const groups=await compose(analysis,{...frame,object},rendered);
      if(id===changed)tables(content,groups);
    } catch(error) {
      if(id===changed)content.textContent=String(error);
    }
  }
  if(frame.directObject){
    const select=document.createElement('select');
    select.setAttribute('aria-label',tr('Прямое дополнение перед причастием'));
    select.add(new Option(tr('Без предшествующего прямого дополнения'),''));
    for (const [g,gender] of [['masculine',tr('м. р.')],['feminine',tr('ж. р.')]]) {
      for (const [n,number] of [['singular',tr('ед. ч.')],['plural',tr('мн. ч.')]]) {
        select.add(new Option(tr('Прямое дополнение перед причастием · ')+gender+', '+number,g+':'+n));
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
    if(section.open && rendered!==mode())void render();
  };
  return {section, refresh(){if(section.open && rendered!==mode())void render()}};
}

async function conjugation(analysis: Analysis) {
  const lemma=analysis.entry[0][0];
  const evidence=await verbEvidence(lemma);
  const uses=reflexiveUses(lemma,evidence);
  let reflexive=analysis.reflexive || uses.default;
  const tail=analysis.tail || '';
  const container=document.createElement('div');
  container.className='fr-conj';
  container.dataset.profileSection='conjugation';
  const group=lemma.endsWith('er') && evidence.tags.length && evidence.tags.every(tag=>tag.startsWith('v1')) ? 1 :
    lemma.endsWith('ir') && evidence.tags.length && evidence.tags.every(tag=>tag.startsWith('v2')) ? 2 : 0;
  const types=[tr('Простые формы'),tr('Составные формы')];
  let type=analysis.compound?.length ? types[1] : types[0];
  const modes:Record<Mode,string>={affirmative:tr('Утверждение'), negative:tr('Отрицание'), question:tr('Вопрос')};
  let mode=analysis.mode || 'affirmative';
  let segments=false, phonetics=false;
  function renderUse() {
    container.replaceChildren();
    const simpleView=document.createElement('div');
    const compoundView=document.createElement('div');
    compoundView.className='fr-compounds';
    const grid=document.createElement('div');
    const modeNote=document.createElement('p');
    modeNote.className='fr-note';
    const frames=constructions(analysis.entry,evidence,reflexive,tail);
    const compoundPanels=frames.map(frame=>compoundPanel(analysis,frame,()=>mode));
    const renderSimple=()=>tables(grid,simple(analysis,segments,reflexive,group,tail,mode,evidence.initialH,
      reflexive && uses.pluralOnly,reflexive && uses.impersonal),phonetics);
    if (analysis.entry[0][3]==='défectif') {
      container.insertAdjacentHTML('beforeend','<p class="fr-note">'+tr('Дефектный глагол. Употребляются не все формы.')+'</p>');
    }
    function selectType(value:string) {
      type=value;
      simpleView.hidden=value===types[1] && !!frames.length;
      compoundView.hidden=!simpleView.hidden;
      if (!compoundView.hidden) for (const panel of compoundPanels) panel.refresh();
    }
    if (frames.length) {
      container.append(choice(tr('Тип формы'),types,type,selectType));
      for (const [i,panel] of compoundPanels.entries()) {
        const matched=analysis.compound?.some(match=>match.scenario===frames[i].title);
        if (frames.length===1 || matched) panel.section.open=true;
        compoundView.append(panel.section);
      }
    }
    selectType(type);
    const controls=document.createElement('div');
    controls.className='fr-conj-options';
    if (uses.available && !uses.default && !tail) {
      const options=[tr('Невозвратная форма'),tr('Возвратная форма')];
      controls.append(choice(tr('Возвратность'),options,options[Number(reflexive)],value=>{
        reflexive=value===options[1];
        renderUse();
        container.querySelector<HTMLElement>('[aria-label="Возвратность"] [aria-pressed="true"]')?.focus();
      }));
    }
    function explainMode() {
      container.dataset.mode=mode;
      modeNote.textContent=mode==='question' ? tr('Вопрос с est-ce que для изъявительного и условного наклонений.') :
        mode==='negative' ? tr('Отрицание ne / n’ … pas. Отдельное причастие прошедшего времени здесь не образует отрицательной конструкции.') : '';
      modeNote.hidden=!modeNote.textContent;
    }
    controls.append(choice(tr('Утверждение, отрицание или вопрос'),Object.values(modes),modes[mode],value=>{
      mode=(Object.keys(modes) as Mode[]).find(key=>modes[key]===value)!;
      explainMode();
      renderSimple();
      if (!compoundView.hidden) for (const panel of compoundPanels) panel.refresh();
    }),modeNote);
    explainMode();
    container.append(controls);
    if (elision(lemma,lemma,evidence.initialH)===undefined) {
      simpleView.insertAdjacentHTML('beforeend','<p class="fr-note">'+tr('Элизия перед начальным h не подтверждена. Строки, зависящие от неё, пропущены.')+'</p>');
    }
    function toggle(label:string, className:string, active:boolean, change:(on:boolean)=>void) {
      const button=document.createElement('button');
      button.type='button';
      button.className='fr-action '+className;
      button.textContent=label;
      button.setAttribute('aria-pressed',String(active));
      button.onclick=()=>{
        const on=button.getAttribute('aria-pressed')!=='true';
        change(on);
        button.setAttribute('aria-pressed',String(on));
        renderSimple();
      };
      simpleView.append(button);
    }
    if (lemma==='venir' || group) toggle(tr('Основы и окончания'),'fr-segments',segments,on=>segments=on);
    if (analysis.entry[1].some(form=>form[7].trim())) {
      const scope=document.createElement('p');
      scope.className='fr-note';
      scope.hidden=!phonetics;
      scope.textContent=tr('Исходная фонетическая запись Morphalou для словоформы в каждой строке.');
      toggle(tr('Фонетика Morphalou'),'fr-segments fr-phonetics',phonetics,on=>{phonetics=on;scope.hidden=!on});
      simpleView.append(scope);
    }
    renderSimple();
    simpleView.append(grid);
    if ((lemma==='sortir' || lemma==='ressortir') && analysis.entry[1].some(form=>form[0].endsWith('sortissant'))) {
      simpleView.insertAdjacentHTML('beforeend','<small>'+tr('Morphalou объединяет разные парадигмы в одной записи. Простые формы здесь могут относиться к разным значениям.')+'</small>');
    }
    if (!frames.length) simpleView.insertAdjacentHTML('beforeend','<p class="fr-note">'+tr('Для этой конструкции нет подтверждённых данных о составных формах.')+'</p>');
    container.append(simpleView,compoundView);
  }
  renderUse();
  return {container, initialH:evidence.initialH, heading:reflexive?reflexiveLemma(lemma,evidence.initialH)+(tail==='compte'?' '+tail:''):lemma};
}

interface Reading { title:string; traits:string; example?:string }
const subjectWords=['je','tu','il','nous','vous','ils'];

function readingList(analysis: Analysis, initialH?:boolean): Reading[] {
  const lemma=analysis.entry[0];
  const readings=new Map<string,Reading>();
  for (const form of analysis.matches) {
    const title=describe([form[3],form[5]]) || lemma[2];
    const traits=[describe([form[6],form[4]==='-'?lemma[5]:form[4],form[2]]),usageLabel[formUsage(analysis.entry,form)]].filter(Boolean).join(' · ');
    const subject=subjectWords[person(form)];
    let example=form[0];
    if (subject && !analysis.reflexive && !analysis.prefix && ['indicative','subjunctive','conditional'].includes(form[3])) {
      const prefix=form[3]==='subjunctive' ? (/^i/.test(subject) ? 'qu’' : 'que ') : '';
      const joins=subject==='je' ? elision(example,lemma[0],initialH) : false;
      if(joins!==undefined) example=prefix+(joins?'j’':subject+' ')+example;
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
  {id:'morphology',label:tr('Морфология')},
  {id:'declension',label:tr('Склонение')},
  {id:'conjugation',label:tr('Спряжение')},
  {id:'government',label:tr('Управление')},
  {id:'collocations',label:tr('Сочетаемость')},
  {id:'synonyms',label:tr('Синонимы')},
  {id:'semantics',label:tr('Семантика')},
  {id:'derivation',label:tr('Словообразование')},
  {id:'phrases',label:tr('Фразы и глаголы')},
  {id:'phonetics',label:tr('Фонетика')},
  {id:'academic',label:'Academic English'},
  {id:'tableaux',label:'Tableaux'},
] as const;
type Section = typeof profileSections[number]['id'];

// Keep the full language toolbar in Classic. The compact profile uses the
// same search form, routes and package controls as the original panel.
function compactProfile(panel:HTMLElement,result:HTMLElement){
  if(document.documentElement.dataset.platinum!=='1')return;
  const picker=document.createElement('select');
  picker.id='fr-language';
  picker.setAttribute('aria-label',tr('Язык лингвистического профиля'));
  for(const id of profileLanguages)picker.add(new Option(tr(languages[id].name),id));
  panel.querySelector('.fr-languages')!.remove();
  const actions=panel.querySelector<HTMLElement>('.fr-actions')!;
  actions.prepend(actions.querySelector('.fr-close')!,picker);
  panel.querySelector('.fr-search')!.classList.remove('sbox');
  const tabs=panel.querySelector<HTMLElement>('.workspace-tabs')!;
  tabs.querySelector('[data-workspace-action=dictionary]')!.remove();
  const compare=tabs.querySelector<HTMLButtonElement>('[data-workspace-action=compare]')!;
  compare.textContent=uiEnglish()?'Compare concepts':'Сравнить понятия';
  compare.classList.add('fr-compare');
  tabs.prepend(compare);
  result.after(tabs);
  return picker;
}

export function attachProfile(panel: HTMLElement, triggers:Record<ProfileLanguage,HTMLButtonElement>, openLemma:(lemma:string,query:string)=>void,
  lookupThesauri:(word:string,language?:string)=>Promise<LocalThesaurusResult>, thematic: ThematicLookup, usage:UsageLookup, tableaux:TableauLookup, serverOnly=false) {
  const input=panel.querySelector('input')!;
  const result=panel.querySelector<HTMLElement>('.fr-result')!;
  const navigation=panel.querySelector<HTMLElement>('.fr-sections')!;
  const live=panel.querySelector<HTMLElement>('.fr-live[role="status"]')!;
  const content=panel.querySelector<HTMLElement>('.fr-content')!;
  const update=panel.querySelector<HTMLButtonElement>('.fr-update')!;
  const updateNeeded=panel.querySelector<HTMLButtonElement>('.fr-update-needed')!;
  const status=panel.querySelector<HTMLElement>('.fr-status')!;
  let sequence=0;
  let section: Section='morphology';
  let dictionaryWord='';
  let completedWord='';
  let language:ProfileLanguage='fr';
  const picker=compactProfile(panel,result);
  const shell=profileShell(panel,triggers.fr,()=>sequence++,Object.values(triggers).filter(b=>b!==triggers.fr),()=>triggers[language]);
  const notice=panel.querySelector<HTMLElement>('.en-notice-text')!;
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-en-notice]'))button.onclick=async()=>{
    button.disabled=true;notice.hidden=false;notice.textContent=tr('Загрузка…');
    try{notice.textContent=await englishPackage.readNotice(document.baseURI,button.dataset.enNotice!);}
    catch(error){notice.textContent=tr('Не удалось открыть уведомление. ')+String(error);}
    finally{button.disabled=false;}
  };
  function setLanguage(next:ProfileLanguage) {
    if(language===next)return;
    sequence++; completedWord='';language=next;section='morphology';
    panel.dataset.language=next;
    if(picker)picker.value=next;
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-profile-language]'))button.setAttribute('aria-pressed',String(button.dataset.profileLanguage===next));
    panel.querySelector<HTMLElement>('#fr-title')!.textContent=tr(languages[next].title);
    input.setAttribute('aria-label',tr(languages[next].input));
    for(const id of Object.keys(languages))panel.querySelector<HTMLElement>('.'+id+'-source-list')!.hidden=id!==next;
    updateNeeded.hidden=true;updateNeeded.textContent=tr(languages[next].update);status.textContent='';
  }

  const loaders=new WeakMap<HTMLElement,()=>void>();
  function selectSection(next: Section) {
    section=next;
    for (const button of navigation.querySelectorAll<HTMLButtonElement>('button')) {
      button.setAttribute('aria-pressed',String(button.dataset.section===section));
      if(picker&&button.dataset.section===section){
        navigation.scrollLeft=button.offsetLeft-(navigation.clientWidth-button.offsetWidth)/2;
      }
    }
    for (const block of result.querySelectorAll<HTMLElement>('[data-profile-section]')) {
      block.hidden=block.dataset.profileSection!==section;
      if (!block.hidden) loaders.get(block)?.();
    }
    for (const article of result.querySelectorAll<HTMLElement>(':scope > section')) {
      article.hidden=section!=='morphology' && !article.querySelector('[data-profile-section="'+section+'"]');
    }
    content.scrollTop=0;
  }
  function navigationFor(active: Section) {
    const available=profileSections.filter(item=>item.id==='tableaux'?language==='fr'&&!serverOnly:result.querySelector('[data-profile-section="'+item.id+'"]'));
    const controls=available.map(item=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.section=item.id;
      button.textContent=tr(item.label);
      button.onclick=()=>{if(item.id==='tableaux')openTableaux();else if(section==='tableaux')void search(item.id);else selectSection(item.id);};
      return button;
    });
    navigation.replaceChildren(...controls);
    navigation.hidden=controls.length===0;
    selectSection(available.some(item=>item.id===active)?active:'morphology');
  }
  function openTableaux(initial?:{id:string;title:string}){
    if(serverOnly)return;
    sequence++;completedWord='';setLanguage('fr');if(!shell.visible)shell.open();else shell.refresh();
    result.replaceChildren();const block=document.createElement('div');block.dataset.profileSection='tableaux';result.append(block);
    navigationFor('tableaux');live.textContent='';attachTableaux(block,tableaux,initial);
    // Keep an explicit route back to morphology without requiring a word.
    const back=document.createElement('button');back.type='button';back.dataset.section='morphology';back.textContent=tr('Морфология');back.onclick=()=>void search('morphology');navigation.prepend(back);
  }
  function message(text: string) {
    result.innerHTML='<p class="fr-message" data-profile-section="morphology">'+esc(text)+'</p>';
    live.textContent=text;
    navigationFor('morphology');
  }
  async function setup() {
    const targetLanguage=language;
    update.disabled=true;
    updateNeeded.disabled=true;
    try {
      await languagePackages[targetLanguage].install(text=>{if(language===targetLanguage)status.textContent=packageProgress(text);});
      if(language===targetLanguage){status.textContent=tr('Пакет готов');if(shell.visible)await search(section);}
    } catch(error) {
      if(language===targetLanguage)status.textContent=tr('Не удалось обновить пакет. ')+String(error);
    } finally { update.disabled=false; updateNeeded.disabled=false; }
  }
  async function search(target: Section) {
    if(target==='tableaux'&&language==='fr'){openTableaux();return;}
    const id=++sequence, word=input.value.trim();
    completedWord='';
    const requestedLanguage=language;
    if(requestedLanguage==='en'&&word)message(tr('Разбор…'));
    const prompt=()=>message(tr('Введи ')+tr(languages[requestedLanguage].input).toLowerCase()+tr(' или словоформу.'));
    const classical=requestedLanguage==='la'||requestedLanguage==='grc';
    if(!word&&language!=='en'&&!classical){prompt();return;}
    if(classical)message(tr('Разбор…'));
    try{
      updateNeeded.hidden=true;
      let pack=await languagePackages[requestedLanguage].status();
      if(serverOnly&&!pack.installed){
        status.textContent=tr('Подключаю языковой пакет…');
        await languagePackages[requestedLanguage].install(text=>{if(id===sequence)status.textContent=packageProgress(text);});
        pack=await languagePackages[requestedLanguage].status();
        if(id===sequence)status.textContent=tr('Пакет готов');
      }
      if(id!==sequence)return;
      updateNeeded.hidden=!pack.installed||pack.current;
      if(!pack.installed){
        const description=classical?scopeDescription(requestedLanguage):requestedLanguage==='fr'?tr('Разбор, спряжение, управление, сочетаемость и синонимы доступны без интернета после загрузки.'):requestedLanguage==='de'?tr('Разбор, склонение и спряжение доступны офлайн после загрузки (около 6 МБ).'):tr('Лемматизация, основные формы глаголов, число, степени сравнения и местоимения. AGID + UniMorph, около 3,7 МБ. После загрузки работает офлайн.');
        result.innerHTML='<div class="fr-install"><h3>'+esc(tr(languages[requestedLanguage].pack))+'</h3><p>'+esc(description)+'</p><button class="btn">'+tr('Подключить пакет')+'</button></div>';
        navigationFor('morphology');
        const button=result.querySelector('button')!;
        button.onclick=async()=>{if(update.disabled)return;button.disabled=true;await setup();button.disabled=false;};
        return;
      }
    }catch(error){if(id===sequence)message(tr(languages[requestedLanguage].error)+' '+String(error));return;}
    if(classical){
      try{
        const rows=word?await analyseLanguage(requestedLanguage,word):[];
        if(id!==sequence)return;
        if(!rows)throw Error(tr('Пакет недоступен. Подключите его заново.'));
        result.replaceChildren(classicalPanel(requestedLanguage,rows,lemma=>{
          if(shell.overlay)shell.hide(false);
          openLemma(lemma,word);
        },example=>{input.value=example;void search('morphology');},word));
        completedWord=word;live.textContent=rows.length?tr('Разбор готов'):'';
        navigationFor('morphology');
      }catch(error){if(id===sequence)message(tr(languages[requestedLanguage].error)+' '+String(error));}
      return;
    }
    if(!word){prompt();return;}
    if(language==='en'){
      try{
        message(tr('Разбор…'));
        const analyses=await analyseLanguage('en',word);
        if(id!==sequence)return;
        if(!analyses)throw Error(tr('Пакет недоступен. Подключите его заново.'));
        const cards=analyses.map(a=>englishCard(a,word,()=>{if(shell.overlay)shell.hide(false);openLemma(a.lemma,word);}));
        if(!cards.length)message(tr('Нет подтверждённого разбора для этой формы.'));
        else{
          result.replaceChildren(...cards);
          live.textContent=tr('Возможные разборы: ')+cards.length;
        }
        // Lexical queries must work even when morphology has no matching form
        // (multiword headwords, rare words). Keep candidates separate.
        const lemmas=[...new Set(analyses.filter(a=>!a.approximate).map(a=>a.lemma))];
        for(const targetSection of ['synonyms','semantics','collocations','government','derivation','phrases','phonetics','academic'] as EnglishLexSection[]){
          const part=dataSection(targetSection,element=>showEnglishLexical(element,targetSection,word,lemmas,lookupThesauri,usage,thematic,w=>{input.value=w;void search(targetSection);},()=>{
            if(id===sequence&&language==='en'&&shell.visible){void search(section);}
          }));
          if(targetSection==='synonyms')part.element.classList.add('fr-synonyms');
          loaders.set(part.element,part.load);result.append(part.element);
        }
        navigationFor(target);
        completedWord=word;
      }catch(error){if(id===sequence)message(tr(languages.en.error)+' '+String(error));}
      return;
    }
    if(language==='de'){
      try {
        message(tr('Разбор…'));
        const [analyses,lex]=await Promise.all([analyseLanguage('de',word),deLexicon(word)]);
        if(id!==sequence)return;
        const openWord=(w:string)=>{if(shell.overlay)shell.hide(false);openLemma(w,w);};
        const cards=(analyses||[]).map(a=>germanCard(a,word,()=>openWord(a.lemma)));
        result.replaceChildren(...cards);
        if(!cards.length)message(tr('Нет подтверждённого разбора для этой формы.'));
        if(lex){
          const morph=document.createElement('div');morph.dataset.profileSection='morphology';
          showGermanCompound(morph,lex,openWord);if(morph.childElementCount)result.prepend(morph);
          const coll=dataSection('collocations',async element=>showGermanCollocations(element,lex,openWord));
          loaders.set(coll.element,coll.load);result.append(coll.element);
          const syn=dataSection('synonyms',async element=>{
            await showGermanSynonyms(element,word,lex,openWord,w=>{input.value=w;void search('synonyms');});
            localThesauri(element,word,lookupThesauri,thematic,'de',w=>{input.value=w;void search('synonyms');});
          });
          syn.element.classList.add('fr-synonyms');loaders.set(syn.element,syn.load);result.append(syn.element);
        }
        completedWord=word;
        live.textContent=tr('Разбор готов');navigationFor(analyses?.some(a=>a.compoundMatches?.length)?'conjugation':target);
      }catch(error){if(id===sequence)message(tr('Не удалось открыть немецкий пакет. ')+String(error));}
      return;
    }
    try {
      message(tr('Разбор…'));
      const analyses=await analyseLanguage('fr',word);
      const cards=[];
      for(const analysis of analyses) {
        const lemma=analysis.entry[0];
        const conj=lemma[2]==='Verbe'?await conjugation(analysis):undefined;
        const card=document.createElement('section');
        card.className='fr-entry';
        const readings=readingList(analysis,conj?.initialH);
        card.innerHTML='<header class="fr-entry-header"><div><h3 lang="fr">'+esc(conj?.heading || lemma[0])+'</h3><p lang="fr">'+
          esc([lemma[2].toLocaleLowerCase('fr'),lemma[3]].filter(Boolean).join(' · '))+'</p></div>'+
          '<button type="button" class="fr-action">'+tr('В словарях')+'</button></header>'+
          (analysis.approximate?'<p class="fr-approx">'+tr('Приблизительное совпадение')+'</p>':'')+
          '<div class="fr-morph" data-profile-section="morphology">'+
          (readings.length?'<p class="fr-query-label">'+tr('Форма ')+'<span lang="fr">'+esc(word)+'</span></p>':'')+
          '<ul class="fr-readings">'+readings.map(reading=>'<li class="fr-reading"><div><strong>'+esc(reading.title)+'</strong>'+
             (reading.traits?'<small>'+esc(reading.traits)+'</small>':'')+'</div>'+
             (reading.example?'<span class="fr-example" lang="fr">'+esc(reading.example)+'</span>':'')+'</li>').join('')+'</ul></div>';
        function openWord(target:string, original:string) {
          if(shell.overlay)shell.hide(false);
          openLemma(target,original);
        }
        card.querySelector('button')!.onclick=()=>openWord(lemma[0],word);
        if(conj)card.append(conj.container);
        if(governmentPOS.has(lemma[2])) {
          const part=dataSection('government',element=>showGovernment(element,lemma[0],lemma[2],conj?.initialH));
          loaders.set(part.element,part.load);
          card.append(part.element);
        }
        if(associationPOS.has(lemma[2])) {
          const part=dataSection('collocations',element=>showAssociations(element,lemma[0],lemma[2],target=>openWord(target,target)));
          loaders.set(part.element,part.load);
          card.append(part.element);
        }
        cards.push(card);
      }
      if(id!==sequence)return;
      if(!cards.length) message(tr('Нет подтверждённого разбора для этой формы.'));
      else result.replaceChildren(...cards);
      const lemmas = [...new Set(analyses.filter(item=>!item.approximate).map(item=>item.entry[0][0]))].filter(lemma=>lemma!==word);
      const part = dataSection('synonyms', async element=>{
        await showSynonyms(element,word,lemmas,target=>{
          if(shell.overlay)shell.hide(false);
          openLemma(target,target);
        }, lemma=>{
          input.value=lemma;
          void search('synonyms');
        });
        localThesauri(element,word,lookupThesauri,thematic);
      });
      part.element.classList.add('fr-synonyms');
      loaders.set(part.element,part.load);
      result.append(part.element);
      completedWord=word;
      if(cards.length)live.textContent=tr('Разбор готов');
      navigationFor(target!=='synonyms' && analyses.some(item=>item.compound?.length) ? 'conjugation' : target);
    } catch(error) {
      if(id===sequence)message(tr('Не удалось открыть французский пакет. ')+String(error));
    }
  }
  function chooseLanguage(next?:string){
    if(!isProfileLanguage(next)||next===language)return;
    setLanguage(next);shell.refresh();void search('morphology');
  }
  if(picker)picker.onchange=()=>chooseLanguage(picker.value);
  else for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-profile-language]')){
    button.onclick=()=>chooseLanguage(button.dataset.profileLanguage);
  }
  update.onclick=()=>{if(!update.disabled)void setup()};
  updateNeeded.onclick=update.onclick;
  panel.querySelector('form')!.onsubmit=event=>{event.preventDefault();void search(section)};
  return {
    close: shell.hide,
    current:()=>shell.visible?{language,word:input.value.trim()}:undefined,
    openTableaux,
    analyseClassical(word:string,lang:'la'|'grc'){
      setLanguage(lang);
      if(shell.visible)shell.refresh();else shell.open();
      input.value=dictionaryWord=word;
      void search('morphology');
    },
    toggle(word: string, nextLanguage:ProfileLanguage='fr', forceWord=false) {
      if(shell.visible && language===nextLanguage && !forceWord) {shell.hide();return;}
      const changed=language!==nextLanguage;
      setLanguage(nextLanguage);
      if(shell.visible)shell.refresh();else shell.open();
      const next=changed||forceWord?(word || input.value):word && word!==dictionaryWord ? word : input.value || word;
      dictionaryWord=word;
      input.value=next;
      if(shell.overlay && next)panel.querySelector<HTMLElement>('#fr-title')?.focus({preventScroll:true});
      else input.focus({preventScroll:true});
      if(forceWord || next.trim()!==completedWord || !completedWord)void search('morphology');
    },
    follow(word: string) {
      if(!shell.visible || !word || section==='tableaux') return;
      dictionaryWord=word;
      if(input.value.trim()===word) return;
      input.value=word;
      void search(language==='en'?section:section==='synonyms'?'synonyms':'morphology');
    },
  };
}
