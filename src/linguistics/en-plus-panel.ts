import {packageProgress,tr} from '../ui/locale';
import {activePlus,installPlus,plusNotice,plusNotices} from './en-plus-package';
import {enPlus} from './client';
import {cmuIPA,cmuStress} from './en-phonetics';
import type {MorphologyEvidence,VerbMembership,VerbClass,DerivationEdge,PlusData} from './en-plus';

export type PlusSection='phonetics'|'government'|'derivation'|'academic';
type Open=(word:string)=>void;
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
 const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;
}
const note=(s:string)=>el('p',s,'fr-note');
function details(s:string,cls=''){const d=el('details','',cls);d.append(el('summary',s));return d;}
function card(parent:HTMLElement,title:string,cls:string){const c=el('section','','card en-lex-card '+cls);c.append(el('h4',title));parent.append(c);return c;}
function link(parent:HTMLElement,title:string,url:string){const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}
function button(word:string,open:Open){const b=el('button',word,'chip en-lex-word');b.type='button';b.lang='en';b.onclick=()=>open(word);return b;}
function paginate<T>(parent:HTMLElement,rows:T[],render:(r:T)=>HTMLElement,step=25){
 const list=el('div'),more=el('button',tr('Показать ещё'),'fr-action');more.type='button';parent.append(list,more);
 let offset=0;function add(){for(const r of rows.slice(offset,offset+step))list.append(render(r));offset+=step;more.hidden=offset>=rows.length;}
 more.onclick=add;add();
}
function showPhonetics(parent:HTMLElement,forms:string[]){
 const c=card(parent,tr('CMUdict · североамериканское произношение'),'en-cmu');
 link(c,'Carnegie Mellon Pronouncing Dictionary','https://github.com/cmusphinx/cmudict');
 c.append(note(tr('IPA — широкое приближённое отображение ARPAbet без слогоделения. Ударение по гласным: 1 — основное, 2 — вторичное, 0 — безударная. Словарь не различает значения омографов и не содержит британских транскрипций.')));
 if(!forms.length){c.append(note(tr('Нет точного произношения в CMUdict.')));return;}
 for(const f of forms){
  const row=el('div','','en-phonetic-row');
  row.append(el('strong',cmuIPA(f)||f,'en-ipa'),el('p',f,'en-arpabet'),note(tr('Ударение по гласным: ')+(cmuStress(f)||tr('не указано'))));
  c.append(row);
 }
}
const pos:Record<string,string>={N:'Noun',V:'Verb',J:'Adjective',R:'Adverb'};
function showMorphy(parent:HTMLElement,data:MorphologyEvidence,word:string,open:Open){
 const c=card(parent,tr('MorphyNet · словообразовательные связи'),'en-morphy');
 link(c,'MorphyNet · CC BY-SA 3.0','https://github.com/kbatsuren/MorphyNet');
 c.append(note(tr('Каждая стрелка — отдельная запись источника: исходное слово → производное. Редкие и спорные данные возможны; это не этимологическое дерево и не автоматически построенная цепочка.')));
 const key=word.toLocaleLowerCase('en');
 const parents=data.edges.filter(r=>r[1].toLocaleLowerCase('en')===key),children=data.edges.filter(r=>r[0].toLocaleLowerCase('en')===key);
 function branch(title:string,rows:DerivationEdge[],incoming:boolean){
  if(!rows.length)return;
  const d=details(title+' · '+rows.length,'en-morphy-branch');d.open=true;c.append(d);
  paginate(d,rows,r=>{
   const row=el('div','','en-morphy-edge');
   const [base,derived,bpos,dpos,affix,kind]=r;
   row.append(incoming?button(base,open):el('strong',base),el('span','→','en-morphy-arrow'),incoming?el('strong',derived):button(derived,open));
   row.append(note((pos[bpos]||bpos)+' → '+(pos[dpos]||dpos)+' · '+(kind==='prefix'?affix+'-':'-'+affix)+' · '+kind));
   return row;
  });
 }
 branch(tr('Исходные слова'),parents,true);branch(tr('Производные слова'),children,false);
 if(!parents.length&&!children.length)c.append(note(tr('Нет точных словообразовательных связей.')));
 const segmentation=card(parent,tr('Морфемная сегментация словоформ · MorphyNet'),'en-segmentation');
 segmentation.append(note(tr('Показаны только записи, в которых исходные сегменты точно складываются в словоформу. Неполные или неаддитивные разборы исключены.')));
 if(!data.segments.length){segmentation.append(note(tr('Нет подтверждённой сегментации для этой формы.')));return;}
 paginate(segmentation,data.segments,r=>{
  const [lemma,form,tag,parts]=r,row=el('div','','en-segment-row'),chips=el('div','','en-lex-chips');
  row.append(button(lemma,open),note(form+' · '+tag));
  for(const p of parts.split('|'))chips.append(el('span',p,'en-morpheme'));
  row.append(chips);return row;
 });
}
type Tree=VerbClass['roles'][number];
function treeText(n:Tree):string{
 const [tag,a,children]=n;
 const attrs=Object.entries(a).map(([k,v])=>k+'='+v).join(' ');
 return tag+(attrs?' '+attrs:'')+(children.length?' ('+children.map(treeText).join('; ')+')':'');
}
function frames(parent:HTMLElement,cls:VerbClass,inherited:boolean){
 const d=details((inherited?tr('Родительский класс · '):tr('Класс · '))+cls.id+' · '+cls.frames.length+tr(' моделей'),'en-vn-class');d.open=!inherited;parent.append(d);
 if(cls.roles.length){
  const roles=details(tr('Семантические роли и ограничения'));for(const r of cls.roles)roles.append(el('p',treeText(r),'en-vn-code'));d.append(roles);
 }
 if(!cls.frames.length)d.append(note(tr('В этой части класса собственные модели отсутствуют.')));
 paginate(d,cls.frames,f=>{
  const box=details(f.description.primary||f.description.secondary||tr('Модель'),'en-vn-frame');
  const syntax=el('div','','en-vn-syntax');
  for(const [tag,attrs,children] of f.syntax){
   const item=el('div','','en-vn-slot');item.append(el('strong',tag),el('span',attrs.value||''));
   if(children.length)item.append(note(children.map(treeText).join('; ')));
   syntax.append(item);
  }
  box.append(syntax);
  if(f.description.secondary)box.append(note(f.description.secondary));
  if(f.examples.length){box.append(el('strong',tr('Примеры класса (источник)')));for(const ex of f.examples)box.append(el('p',ex,'en-vn-example'));}
  if(f.semantics.length){const logic=details(tr('Формальная семантика'));for(const p of f.semantics)logic.append(el('p',treeText(p),'en-vn-code'));box.append(logic);}
  return box;
 },15);
}
function showVerbnet(parent:HTMLElement,rows:VerbMembership[],q:string,open:Open){
 const c=card(parent,tr('VerbNet 3.4 · синтаксис и семантические роли'),'en-verbnet');
 link(c,'University of Colorado · VerbNet','https://verbs.colorado.edu/verbnet/');
 c.append(note(tr('Членство в классе — из VerbNet. Схемы и примеры относятся к классу, а не обязательно к каждому значению конкретного глагола. Родительские модели показаны отдельно, без утверждения обязательного наследования всех конструкций.')));
 if(!rows.length){c.append(note(tr('Нет точного членства в классе для этого запроса.')));return;}
 for(const {member,parents} of rows){
  const section=el('div','','en-vn-membership');c.append(section);
  const own=member.members.filter(m=>(m.name||'').replace(/_/g,' ').toLocaleLowerCase('en')===q.toLocaleLowerCase('en'));
  section.append(el('h5',member.id));
  for(const m of own)section.append(note([m.verbnet_key,m.wn,m.grouping,m.features].filter(Boolean).join(' · ')));
  const others=details(tr('Другие члены класса · ')+member.members.length,'en-vn-members');
  const chips=el('div','','en-lex-chips');others.append(chips);
  for(const w of new Set(member.members.map(m=>m.name?.replace(/_/g,' ')).filter(Boolean)))chips.append(button(w!,open));
  section.append(others);frames(section,member,false);for(const p of parents)frames(section,p,true);
 }
}
function showAcademic(parent:HTMLElement,rows:PlusData['academic']){
 const c=card(parent,'Academic Keyword List · Magali Paquot (2010)','en-akl');
 link(c,'Université catholique de Louvain · AKL · CC BY 4.0','https://uclouvain.be/en/research-institutes/ilc/cecl/the-academic-keyword-list-akl');
 c.append(note(tr('Общеакадемическая лексика, выделенная по ключевости; не рейтинг частот и не список академической сочетаемости. Опубликованный список содержит 927 записей вместо заявленных 930. Принадлежность слова списку не делает все его значения академическими.')));
 if(!rows.length)c.append(note(tr('Точного совпадения в AKL нет.')));
 else for(const [word,pos] of rows)c.append(el('p',word+' · '+pos,'en-akl-hit'));
}
function installBox(parent:HTMLElement,reload:()=>void){
 const c=card(parent,tr('Расширенный английский пакет'),'en-plus-install');
 c.append(note(tr('CMUdict, MorphyNet, VerbNet, AKL · около 8,4 МБ. Устанавливается отдельно, не заменяет морфологию или WordNet.')));
 const b=el('button',tr('Подключить расширенный пакет'),'btn'),status=note('');b.type='button';status.setAttribute('role','status');c.append(b,status);
 b.onclick=async()=>{b.disabled=true;try{await installPlus(document.baseURI,t=>status.textContent=packageProgress(t));if(parent.isConnected)reload();}catch(e){status.textContent=tr('Не удалось подключить: ')+String(e);}finally{b.disabled=false;}};
}
function notices(parent:HTMLElement,reload:()=>void){
 const d=details(tr('Источники и обновление расширенного пакета'),'en-plus-notices'),b=el('button',tr('Обновить расширенный пакет'),'fr-action'),status=note(''),pre=el('pre','','en-notice-text');
 b.type='button';pre.hidden=true;d.append(b,status);parent.append(d);
 b.onclick=async()=>{b.disabled=true;try{await installPlus(document.baseURI,t=>status.textContent=packageProgress(t));if(parent.isConnected)reload();}catch(e){status.textContent=tr('Не удалось обновить: ')+String(e);}finally{b.disabled=false;}};
 const row=el('div','','en-lex-chips');d.append(row,pre);
 for(const n of plusNotices){
  const control=el('button',n,'chip');control.type='button';control.onclick=async()=>{pre.hidden=false;try{pre.textContent=await plusNotice(document.baseURI,n);}catch(e){pre.textContent=String(e);}};row.append(control);
 }
}
export async function showEnglishPlus(parent:HTMLElement,section:PlusSection,word:string,open:Open,reload:()=>void){
 parent.replaceChildren(note(tr('Чтение расширенных данных…')));
 try{
  if(!await activePlus(document.baseURI)){parent.replaceChildren();if(parent.isConnected)installBox(parent,reload);return;}
  if(section==='phonetics'){const data=await enPlus(word,'phonetics');parent.replaceChildren();if(data)showPhonetics(parent,data);}
  else if(section==='derivation'){const data=await enPlus(word,'morphy');parent.replaceChildren();if(data)showMorphy(parent,data,word,open);}
  else if(section==='government'){const data=await enPlus(word,'verbnet');parent.replaceChildren();if(data)showVerbnet(parent,data,word,open);}
  else if(section==='academic'){const data=await enPlus(word,'academic');parent.replaceChildren();if(data)showAcademic(parent,data);}
  notices(parent,reload);
 }catch(e){parent.replaceChildren(note(tr('Не удалось открыть расширенные данные: ')+String(e)));installBox(parent,reload);}
}
