import {tr} from '../ui/locale';
import { deLexicon } from './client';
import { showSynonyms } from './profile-synonyms';
import type { SynonymEntry } from './fr';
import { memberKey } from './de-lexicon';
type Lex=NonNullable<Awaited<ReturnType<typeof deLexicon>>>;
const p=(s:string)=>Object.assign(document.createElement('p'),{className:'fr-note',textContent:s});
const h=(s:string)=>Object.assign(document.createElement('h4'),{textContent:s});
const link=(s:string,action:()=>void)=>Object.assign(document.createElement('button'),{type:'button',className:'fr-action',textContent:s,onclick:action});
export async function showGermanSynonyms(element:HTMLElement,word:string,lex:Lex,open:(w:string)=>void,select:(w:string)=>void){
 const lookup=async(w:string):Promise<SynonymEntry[]|undefined>=>{
   const data=w===word?lex:await deLexicon(w);
   if(!data?.groups)return;
   return data.groups.length?[[w,data.groups.map((g,i)=>[tr('Группа ')+(i+1),g.filter(x=>memberKey(x)!==memberKey(w))])]]:[];
 };
 await showSynonyms(element,word,lex.lemmas.filter(l=>l!==word),w=>open(w.replace(/(?:\s+\([^()]+\))+$/u,'')),select,lookup,'de','OpenThesaurus');
 const source=document.createElement('a');source.href='https://www.openthesaurus.de/';source.textContent=tr('OpenThesaurus · источник и лицензия');source.target='_blank';source.rel='noopener';
 element.append(p(tr('Группы близких слов и ассоциаций, не строгие классы взаимозаменяемости. Пометы сохранены; отдельные антонимы база не маркирует.')),source);
}
export function showGermanCollocations(el:HTMLElement,lex:Lex,open:(w:string)=>void){
 el.append(p(tr('UD German GSD r2.18 · синтаксически связанные слова. Частота в этом корпусе, не показатель устойчивости.')));
 if(!lex.hasLexicon){el.append(p(tr('Обновите немецкий пакет.')));return;}
 if(!lex.collocations.length){el.append(p(tr('Подходящих корпусных связей не найдено.')));return;}
 const roles:Record<string,string>={obj:tr('дополнение'),nsubj:tr('подлежащее'),obl:tr('предложная / косвенная группа'),amod:tr('определение'),nmod:tr('именная группа'),advmod:tr('наречное определение')};
 for(const {lemma,pos,rows} of lex.collocations){
   const section=document.createElement('section');section.className='fr-evidence-card card';
   section.append(h(lemma+' · '+pos));
   const render=(target:HTMLElement,items:typeof rows)=>{for(const [dir,rel,w,,prep,n] of items){
     const row=document.createElement('div');row.className='de-gov-pattern';
     const phrase=dir==='head'?[lemma,prep,w].filter(Boolean).join(' · '):[w,prep,lemma].filter(Boolean).join(' · ');
     row.append(link(phrase,()=>open(w)),p((roles[rel]||rel)+' · '+n+tr(' наблюд.')));target.append(row);
   }};
   render(section,rows.filter(r=>r[5]>1));
   const once=rows.filter(r=>r[5]===1);
   if(once.length){const details=document.createElement('details');const sum=document.createElement('summary');sum.textContent=tr('Единичные наблюдения (')+once.length+')';details.append(sum);render(details,once);section.append(details);}
   el.append(section);
 }
}
export function showGermanCompound(el:HTMLElement,lex:Lex,open:(w:string)=>void){
 if(!lex.compounds.length)return;
 const box=document.createElement('div');box.className='fr-morph de-compound-analysis';
 box.append(h(tr('Возможное разложение сложного слова')),p(tr('Лексиконные гипотезы: компоненты существуют как отдельные существительные; связь и значение требуют проверки.')));
 for(const parts of lex.compounds){
   const row=document.createElement('div');row.className='fr-synonym-words';
   parts.forEach((part,i)=>{if(i)row.append(document.createTextNode(' + '));row.append(link(part.lemma,()=>open(part.lemma)));if(part.link)row.append(document.createTextNode(' + '+part.link));});
   box.append(row);
 }
 el.append(box);
}
