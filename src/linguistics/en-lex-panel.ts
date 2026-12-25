import {packageProgress,tr} from '../ui/locale';
import {showEnglishPlus,type PlusSection} from './en-plus-panel';
import type {CorpusRow,SemanticSense,SemanticLink,LexicalData} from './en-lex';
import {enLexical} from './client';
import {activeLexicon,installLexicon,lexicalNotice,lexicalNotices} from './en-lex-package';
import {localThesauri,type LocalThesaurusResult} from '../ui/thesaurus';
import type {ThematicLookup} from '../ui/thematic-mentions';
export type EnglishLexSection='synonyms'|'semantics'|'collocations'|'government'|'derivation'|'phrases'|'phonetics'|'academic';
export type UsageLookup=(word:string,kind?:'usage'|'activator')=>Promise<LocalThesaurusResult>;
type Open=(word:string)=>void;
const pos:Record<string,string>={n:'Noun',v:'Verb',a:'Adjective',s:'Adjective satellite',r:'Adverb',VERB:'Verb',NOUN:'Noun',ADJ:'Adjective',ADV:'Adverb',PROPN:'Proper noun',AUX:'Auxiliary',PRON:'Pronoun',PART:'Particle',ADP:'Adposition',SCONJ:'Subordinator'};
const relation:Record<string,string>={hypernym:tr('Гиперонимы · родовое понятие'),hyponym:tr('Гипонимы · видовое понятие'),instance_hypernym:tr('Класс экземпляра'),instance_hyponym:tr('Экземпляры'),similar:tr('Близкие значения'),antonym:tr('Антонимы'),mero_part:tr('Части'),holo_part:tr('Целое'),entails:tr('Следствие'),causes:tr('Причина'),derivation:tr('Словообразовательная связь'),pertainym:tr('Отношение к слову'),also:tr('См. также')};
const corpusLabels:Record<string,string>={obj:tr('Прямое дополнение'),iobj:tr('Косвенное дополнение'),amod:tr('Определение'),advmod:tr('Наречный модификатор'),nmod:tr('Именная зависимость'),obl:tr('Косвенная / обстоятельственная группа'),xcomp:tr('Открытая предикативная зависимость'),ccomp:tr('Придаточное дополнение'),'compound:prt':tr('Глагольная частица'),'rev:obj':tr('Глагол при дополнении'),'rev:amod':tr('Существительное при определении'),'rev:advmod':tr('Слово при наречии'),'rev:nmod':tr('Главное слово именной группы'),'rev:obl':tr('Главное слово косвенной группы'),'rev:compound:prt':tr('Глагол при частице')};
function node<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
 const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;
}
function note(text:string){return node('p',text,'fr-note');}
function card(parent:HTMLElement,title:string,cls=''){
 const e=node('section','','card en-lex-card '+cls);e.append(node('h4',title));parent.append(e);return e;
}
function button(word:string,open:Open){
 const b=node('button',word,'chip en-lex-word');b.type='button';b.lang='en';b.onclick=()=>open(word);return b;
}
function chips(words:string[],open:Open){
 const row=node('div','','en-lex-chips');for(const w of words)row.append(button(w,open));return row;
}
function link(text:string,url:string){
 const a=node('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function source(parent:HTMLElement,sourceName:string,url:string,license:string){
 const p=note(tr('Источник: '));p.append(link(sourceName,url),document.createTextNode(' · '+license));parent.append(p);
}
function details(label:string,cls=''){
 const d=node('details','',cls);d.append(node('summary',label));return d;
}
function senseCard(a:SemanticSense,kind:EnglishLexSection,open:Open){
 const e=details(a.lemma+' · '+(pos[a.pos]||a.pos)+' · '+(a.definitions[0]||a.id),'en-lex-sense');e.open=kind==='synonyms';
 e.append(note(a.id));const body=node('div','','en-lex-sense-body');e.append(body);
 for(const definition of a.definitions)body.append(node('p',definition,'en-lex-definition'));
 if(kind==='synonyms'){
  body.append(node('strong',tr('Синонимы этого значения')));body.append(a.synonyms.length?chips(a.synonyms,open):note(tr('Других слов в синсете нет.')));
 }
 const links=a.links.filter(l=>kind==='synonyms'?l.kind==='antonym':kind==='derivation'?['derivation','pertainym'].includes(l.kind):!['antonym','derivation','pertainym'].includes(l.kind));
 const groups=new Map<string,SemanticLink[]>();for(const l of links){const list=groups.get(l.kind)||[];list.push(l);groups.set(l.kind,list);}
 for(const [type,rows] of groups){
  const block=node('div','','en-lex-relations');block.append(node('strong',relation[type]||type));
  for(const l of rows){const row=node('div','','en-lex-relation');row.append(chips(l.words,open));if(l.definition)row.append(note(l.definition+(l.pos?' · '+(pos[l.pos]||l.pos):'')));block.append(row);}body.append(block);
 }
 return e;
}
function showWordnet(parent:HTMLElement,data:LexicalData['wordnet'],kind:EnglishLexSection,open:Open){
 const block=card(parent,'Open English WordNet 2025','en-wordnet');
 source(block,'Open English WordNet / Princeton WordNet','https://en-word.net/','CC BY 4.0');
 const senses=data.senses.filter(s=>kind==='derivation'?s.links.some(l=>['derivation','pertainym'].includes(l.kind)):kind==='semantics'?s.links.some(l=>!['antonym','derivation','pertainym'].includes(l.kind)):true);
 if(!senses.length){block.append(note(tr('Для этого запроса нет соответствующих связей в WordNet.')));return;}
 block.append(note(tr('Смысловые группы разделены по значениям. Слова в разных синсетах не объединяются в общий ряд.')));
 const list=node('div');block.append(list);
 let offset=0;
 const more=node('button',tr('Показать ещё значения'),'fr-action');more.type='button';
 const render=()=>{for(const s of senses.slice(offset,offset+20))list.append(senseCard(s,kind,open));offset+=20;more.hidden=offset>=senses.length;};
 render();more.onclick=render;block.append(more);
}
function corpusText(row:CorpusRow,word:string){
 const [,r,w,op,prep]=row;
 const pattern=r.startsWith('rev:')?w+' — '+(prep?prep+' — ':'')+word:word+(prep?' — '+prep:'')+' — '+w;
 return pattern+' · '+(corpusLabels[r]||r)+' · '+(pos[op]||op);
}
function showCorpus(parent:HTMLElement,rows:CorpusRow[],kind:EnglishLexSection,word:string,open:Open){
 const block=card(parent,kind==='phrases'?tr('Глагольные частицы · UD English EWT'):tr('Корпусные связи · UD English EWT'),'en-corpus');
 source(block,'UD English EWT 2.18','https://universaldependencies.org/treebanks/en_ewt/','CC BY-SA 4.0');
 block.append(note(tr('Наблюдаемые зависимости в корпусе. Число — количество рёбер, не частота во всём языке. Предложная группа не обязательно является обязательным аргументом. Исходные предложения не включены.')));
 const selected=rows.filter(r=>kind==='phrases'?r[1]==='compound:prt':kind==='government'?['obj','iobj','obl','xcomp','ccomp','nmod'].includes(r[1]):r[1]!=='compound:prt'&&r[1]!=='rev:compound:prt');
 if(!selected.length){block.append(note(tr('В этом небольшом корпусе подходящих связей нет.')));return;}
 const list=node('div');block.append(list);
 let offset=0;
 const more=node('button',tr('Показать ещё'),'fr-action');more.type='button';
 function render(){
  for(const r of selected.slice(offset,offset+30)){
   const d=details(corpusText(r,word)+' · '+r[5],'en-corpus-row');
   const p=note(tr('Исходная часть речи: ')+(pos[r[0]]||r[0])+' · UD '+r[1]);d.append(p,button(r[1]==='compound:prt'?word+' '+r[2]:r[2],open));
   if(r[6].length)d.append(note(tr('Идентификаторы предложений: ')+r[6].join('; ')));
   list.append(d);
  }
  offset+=30;more.hidden=offset>=selected.length;
 }
 render();more.onclick=render;block.append(more);
}
function showRoget(parent:HTMLElement,result:LexicalData['roget'],word:string,open:Open){
 const block=card(parent,tr('Roget · исторический тематический указатель'),'en-roget');
 source(block,'Roget, eBook #10681','https://www.gutenberg.org/ebooks/10681',tr('историческая электронная редакция'));
 block.append(note(tr('Рубрики, в тексте или заголовке которых встречается точное слово / выражение. Это не список взаимозаменяемых синонимов. Исторический язык может быть устаревшим.')));
 if(!result.total){block.append(note(tr('Нет точных упоминаний для этого запроса.')));return;}
 block.append(note((word.startsWith('#')?tr('Номер рубрики: ')+word+' · ':'')+tr('Найдено рубрик: ')+result.total+(result.total>result.topics.length?tr(' · показаны первые ')+result.topics.length:'')));
 const list=node('div');block.append(list);
 let offset=0;
 const more=node('button',tr('Показать ещё рубрики'),'fr-action');more.type='button';
 function render(){
  for(const [id,title,body,refs] of result.topics.slice(offset,offset+15)){
   const d=details(id+'. '+title,'en-roget-topic');d.dataset.topic=id;
   // Construct source text lazily, preserving line breaks. Explicit numbered links below.
   d.addEventListener('toggle',()=>{if(d.open&&d.childElementCount===1){
    const pre=node('div','','en-roget-text');pre.lang='en';pre.textContent=body;d.append(pre);
    if(refs.length){
     const related=node('div','','en-lex-relations');related.append(node('strong',tr('Перекрёстные ссылки источника')));
     const row=node('div','','en-lex-chips');for(const [n,title] of refs){const b=button(n+'. '+title,()=>open('#'+n));row.append(b);}related.append(row);d.append(related);
    }
   }});
   list.append(d);
  }
  offset+=15;more.hidden=offset>=result.topics.length;
 }
 render();more.onclick=render;block.append(more);
}
function renderUsage(parent:HTMLElement,result:LocalThesaurusResult,activator=false){
 const block=card(parent,activator?tr('Longman Activator · выбор слова'):tr('Мои словари сочетаемости'),activator?'en-local-activator':'en-local-usage');
 block.append(note(tr('Оригинальные статьи включённых локальных источников. Группы и примеры сохраняют разметку источника; определения и конструкции не генерируются.')));
 if(result.unavailable){block.append(note(tr('Библиотека ещё не готова.')));return;}
 if(!result.count){block.append(note(activator?tr('Подключите или включите Longman Activator.'):tr('Подключите или включите словари сочетаемости.')));return;}
 if(!result.articles.length){block.append(note(tr('В выбранных источниках нет этой статьи.')));return;}
 for(const a of result.articles){
  const d=details(a.source+' · '+a.heading,'en-usage-source');block.append(d);
  if(a.groups?.length){
   for(const g of a.groups){
    const div=node('div','','en-usage-group');
    for(const row of g.rows)div.append(node(row.kind==='heading'?'strong':'p',row.text,'en-usage-'+row.kind));
    d.append(div);
   }
   const original=details(tr('Исходная статья'));original.append(node('div',a.text,'fr-local-article'));d.append(original);
  }else d.append(node('div',a.text,'fr-local-article'));
 }
}
function installBox(parent:HTMLElement,reload:()=>void){
 const e=card(parent,tr('Открытые английские данные'),'en-lex-install');
 e.append(note(tr('WordNet 2025, Roget и UD EWT · около 8,6 МБ. Отдельно от морфологии, после загрузки офлайн.')));
 const b=node('button',tr('Подключить лексический пакет'),'btn');b.type='button';
 const status=note('');status.setAttribute('role','status');e.append(b,status);
 b.onclick=async()=>{b.disabled=true;try{await installLexicon(document.baseURI,t=>status.textContent=packageProgress(t));if(parent.isConnected)reload();}catch(e){status.textContent=tr('Не удалось подключить: ')+String(e);}finally{b.disabled=false;}};
}
function notices(parent:HTMLElement,reload:()=>void){
 const d=details(tr('Источники и обновление лексикона'),'en-lex-notices');parent.append(d);
 const controls=node('div','','en-lex-chips'),p=node('pre','','en-notice-text');p.hidden=true;
 const update=node('button',tr('Обновить лексический пакет'),'fr-action');update.type='button';const status=note('');
 update.onclick=async()=>{update.disabled=true;try{await installLexicon(document.baseURI,t=>status.textContent=packageProgress(t));if(parent.isConnected)reload();}catch(e){status.textContent=tr('Не удалось обновить: ')+String(e);}finally{update.disabled=false;}};
 d.append(update,status,controls,p);
 for(const name of lexicalNotices){
  const b=node('button',name,'chip');b.type='button';b.onclick=async()=>{p.hidden=false;p.textContent=tr('Загрузка…');try{p.textContent=await lexicalNotice(document.baseURI,name);}catch(e){p.textContent=String(e);}};controls.append(b);
 }
}
export async function showEnglishLexical(element:HTMLElement,section:EnglishLexSection,word:string,lemmas:string[],lookupThesauri:(word:string,lang?:string)=>Promise<LocalThesaurusResult>,usage:UsageLookup,thematic:ThematicLookup,open:Open,rerender:()=>void){
 element.replaceChildren();
 const choices=[...new Set([word,...lemmas])];let sequence=0;
 const row=node('div','','en-lex-query'),label=node('label',tr('Слово / лемма: ')),select=node('select');
 for(const w of choices){const option=node('option',w);option.value=w;select.append(option);}label.append(select);row.append(label);
 const refresh=node('button',tr('Обновить'),'fr-action');refresh.type='button';row.append(refresh);element.append(row);
 const results=node('div');element.append(results);
 async function load(){
  const mine=++sequence,q=select.value;
  results.replaceChildren(note(tr('Поиск…')));
  const current=()=>mine===sequence&&element.isConnected;
  const local=node('div'),openData=node('div'),plus=node('div');
  results.replaceChildren(local,plus,openData);
  // Independently installed resources must remain available when the older
  // lexical package is absent or fails. Separate detached containers guard
  // against out-of-order results when the lemma selector changes.
  if(['government','derivation','phonetics','academic'].includes(section))void showEnglishPlus(plus,section as PlusSection,q,open,rerender);
  if(section==='phonetics'||section==='academic')return;
  if(section==='synonyms')localThesauri(local,q,lookupThesauri,thematic,'en',open);
  if(section==='collocations'||section==='government'||(section==='semantics'&&!q.startsWith('#'))){
   try{const r=await usage(q,section==='semantics'?'activator':'usage');if(!current())return;renderUsage(local,r,section==='semantics');}
   catch(error){if(current())local.append(note(tr('Ошибка локальных источников: ')+String(error)));}
  }
  if(!current())return;
  try{
   if(!await activeLexicon(document.baseURI)){if(current())installBox(openData,rerender);return;}
   if(!current())return;
   openData.append(note(tr('Чтение открытых данных…')));
   const network=section==='synonyms'||section==='semantics'||section==='derivation'||section==='phrases';
   const [wn,roget,corpus]=await Promise.all([
    network?enLexical(q,'wordnet'):Promise.resolve(undefined),
    section==='semantics'?enLexical(q,'roget'):Promise.resolve(undefined),
    ['government','collocations','phrases'].includes(section)?enLexical(q,'corpus'):Promise.resolve(undefined)
   ]);
   if(!current())return;
   openData.replaceChildren();
   if(wn&&section!=='phrases')showWordnet(openData,wn,section,open);
   if(roget)showRoget(openData,roget,q,open);
   if(wn&&section==='phrases'){
    const block=card(openData,tr('Многословные глагольные леммы · WordNet'),'en-multiword');
    block.append(note(tr('Леммы, начинающиеся с выбранного слова. Не все являются фразовыми глаголами; разделимость и управление не определяются автоматически.')));
    if(wn.multi.length)block.append(chips(wn.multi,open));else block.append(note(tr('Нет многословных глагольных лемм.')));
    if(q.includes(' ')&&wn.senses.length)showWordnet(openData,wn,'synonyms',open);
   }
   if(corpus)showCorpus(openData,corpus,section,q,open);
   notices(openData,rerender);
  }catch(error){if(current()){openData.replaceChildren(note(tr('Не удалось открыть лексические данные: ')+String(error)));installBox(openData,rerender);}}
 }
 select.onchange=refresh.onclick=()=>void load();
 await load();
}
