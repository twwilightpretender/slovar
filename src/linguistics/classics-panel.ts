import {uiEnglish,tr} from '../ui/locale';
import {classicalStatus} from './classics-status';
import type {ClassicalAnalysis} from './classics';
import {classicPackages} from './classics-package';

const t=(ru:string,en:string)=>uiEnglish()?en:ru;
const labels:Record<string,[string,string]>={
 ADP:['Предлог','Adposition'],CONJ:['Союз','Conjunction'],ADV:['Наречие','Adverb'],
 PART:['Частица','Particle'],INTJ:['Междометие','Interjection'],INVAR:['неизменяемое','invariable'],
 PRON:['Местоимение','Pronoun'],NUM:['Числительное','Numeral'],GDV:['Герундив','Gerundive'],
 GER:['Герундий','Gerund'],SUP:['Супин','Supine'],OPT:['Оптатив','Optative'],
 DEP:['отложительный','deponent'],MP:['средний / страд.','middle / passive'],
 IMPF:['имперфект','imperfect'],PLUP:['плюсквамперфект','pluperfect'],FUTPRF:['будущее II','future perfect'],
 COMP:['сравнительная степень','comparative'],SUPER:['превосходная степень','superlative'],
 ART:['Артикль','Article'],MID:['средний залог','middle voice'],
 N:['Существительное','Noun'],PROPN:['Имя собственное','Proper noun'],ADJ:['Прилагательное','Adjective'],
 V:['Глагол','Verb'],'V.PTCP':['Причастие','Participle'],'V.MSDR':['Отглагольное имя','Verbal noun'],
 NOM:['Именительный','Nominative'],ACC:['Винительный','Accusative'],VOC:['Звательный','Vocative'],
 GEN:['Родительный','Genitive'],DAT:['Дательный','Dative'],ABL:['Аблатив','Ablative'],LOC:['Местный','Locative'],
 MASC:['м. р.','masc.'],FEM:['ж. р.','fem.'],NEUT:['ср. р.','neut.'],
 SG:['ед. ч.','sg.'],DU:['дв. ч.','dual'],PL:['мн. ч.','pl.'],
 IND:['Изъявительное','Indicative'],SBJV:['Конъюнктив','Subjunctive'],IMP:['Императив','Imperative'],
 ACT:['действ.','active'],PASS:['страд.','passive'],NFIN:['Инфинитив','Infinitive'],
 PRS:['наст. вр.','present'],FUT:['буд. вр.','future'],PST:['прош. вр.','past'],PFV:['сов. вид','perfective'],
 IPFV:['несов. вид','imperfective'],AOR:['аорист','aorist'],PRF:['перфект','perfect'],
 '1':['1-е л.','1st person'],'2':['2-е л.','2nd person'],'3':['3-е л.','3rd person'],
};
const describe=(tags:string)=>tags.replace('PST;PFV','PRF').replace('PST;IPFV',t('имперфект','imperfect'))
 .split(';').map(part=>part.split('+').map(k=>labels[k]?.[uiEnglish()?1:0]??k).join(' / ')).join(' · ');
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>Object.assign(document.createElement(tag),{textContent:text,className});

export function scopeDescription(lang:'la'|'grc'){
 return (lang==='la'?'UniMorph · LatInfLexi · Perseus AGLDT · 6.34 MB. ':'UniMorph · Perseus AGLDT · 1.22 MB. ')+
  t('Часть парадигм неполная. В AGLDT показаны разборы из текстов. В учебных таблицах возможны расчётные формы.',
  'Partial paradigms. AGLDT provides corpus analyses. Teaching tables may include generated forms.');
}

export function classicalPanel(lang:'la'|'grc',analyses:ClassicalAnalysis[],open:(word:string)=>void,search:(word:string)=>void,query:string){
 const result=el('div','','classical-forms');
 result.dataset.profileSection='morphology';
 const state=classicalStatus(analyses);
 result.dataset.reading=state;
 if(query){
  const copy=el('button',t('Копировать форму','Copy form')+' · '+query,'fr-action');
  copy.type='button';
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(query);copy.textContent=tr('Скопировано')+' · '+query;}
   catch{copy.textContent=tr('Не удалось скопировать')+' · '+query;}
  };
  result.append(copy);
 }
 if(state==='multiple')result.append(el('p',t('Несколько возможных разборов. Сверь форму с контекстом.','Several readings are possible. Check the context.'),'fr-note'));
 if(state==='lemma')result.append(el('p',t('Найден заголовок, но у формы нет разбора.','The headword matches, but the form has no analysis.'),'fr-note'));
 if(analyses[0]?.enclitic)result.append(el('p',t('Возможное членение с союзом -que. Ниже дан разбор слова без -que.','Possible enclitic -que. Readings below are for the word without -que.'),'fr-note'));
 if(!analyses.length){
  result.append(el('p',!query?t('Введи словоформу или выбери пример.','Enter a form or try an example.'):t('В этом пакете форма не найдена. Попробуй один из примеров.','No match in this package. Try an example.'),'fr-message'));
  for(const word of lang==='la'?['puellae','hominis','amāvit']:['λόγου','ἀνθρώποις','ἔλαβον']){
   const b=el('button',word,'chip');b.lang=lang;b.type='button';b.onclick=()=>search(word);result.append(b);
  }
 }
 for(const a of analyses){
  const card=el('section','','fr-entry'),header=el('div','','fr-entry-header'),info=el('div');
  const title=el('h3',a.lemma);title.lang=lang;
  info.append(title,el('p',describe(a.pos)+' · '+a.source+(a.supplement||a.source==='LatInfLexi'?t(' · парадигма',' · paradigm'):'')));
  if(a.related){
   const head=a.related,related=el('button',t('См. также ','See also ')+head,'chip');
   related.type='button';related.onclick=()=>search(head);info.append(related);
  }
  const go=el('button',tr('В словарях'),'fr-action');go.type='button';go.onclick=()=>open(a.lemma);
  header.append(info,go);card.append(header);
  if(a.approximate)card.append(el('p',t('Вариант написания или диакритики','Spelling or diacritic variant'),'fr-approx'));
  if(!a.matches.length)card.append(el('p',t('Совпадение по заголовку','Lemma match'),'fr-note'));
  const row=(r:ClassicalAnalysis['forms'][number])=>{
   const line=el('div','','fr-reading'),word=el('strong',r.form);word.lang=lang;
   line.append(word,el('span',describe(r.tags)));return line;
  };
  card.append(...a.matches.map(row));
  const table=el('details');table.append(el('summary',t('Формы в пакете','Forms in package')+' · '+a.forms.length));
  table.ontoggle=()=>{
   if(!table.open||table.children.length>1)return;
   const rows=el('div');
   const draw=(key='')=>{
    rows.replaceChildren();
    for(const r of a.forms){
     if(key&&!r.tags.split(';').includes(key))continue;
     const line=row(r);if(a.matches.includes(r))line.classList.add('matched');rows.append(line);
    }
   };
   if(a.forms.length>15){
    const filter=el('select','','chip');
    filter.setAttribute('aria-label',t('Признак формы','Form feature'));
    filter.append(new Option(t('Все формы','All forms'),''));
    for(const k of new Set(a.forms.flatMap(r=>r.tags.split(';'))))filter.append(new Option(describe(k),k));
    filter.onchange=()=>draw(filter.value);table.append(filter);
   }
   table.append(rows);draw();
  };
  card.append(table);result.append(card);
 }
 const credits=el('details','','classical-credits');
 const text=el('pre');
 credits.append(el('summary',t('Источники и лицензии','Sources and licences')),text);
 credits.ontoggle=async()=>{
  if(!credits.open||text.textContent)return;
  text.textContent=tr('Загрузка…');
  try{text.textContent=await classicPackages[lang].readNotice(document.baseURI,'NOTICE.txt');}
  catch{text.textContent=tr('Не удалось открыть уведомление. ');}
 };
 result.append(el('p',scopeDescription(lang),'fr-note'),credits);
 return result;
}
