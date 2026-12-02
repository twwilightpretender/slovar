import { elision, type Frame } from './constructions';
import { person, normative, compoundNames, compoundSlot, acceptsParticiple } from './grammar';
import type {Analysis} from './fr';
import {analyse} from './client';
const labels: Record<string,string> = {indicative:'Indicatif', conditional:'Conditionnel', imperative:'Impératif', subjunctive:'Subjonctif', participle:'Participe', infinitive:'Infinitif', present:'présent', imperfect:'imparfait', future:'futur simple', simplePast:'passé simple', past:'passé', masculine:'masculin', feminine:'féminin', singular:'singulier', plural:'pluriel', firstPerson:'1ʳᵉ pers.', secondPerson:'2ᵉ pers.', thirdPerson:'3ᵉ pers.'};
export function describe(values: string[]) { return values.filter(s=>s && s!=='-').map(s=>labels[s] || s).join(' · '); }
const subjects = ['je','tu','il / elle','nous','vous','ils / elles'];
export interface Row { label:string; word:string; selected:boolean; order:number }
function add(groups:Map<string,Row[]>,title:string,row:Row) {
  if(!groups.has(title)) groups.set(title,[]);
  groups.get(title)!.push(row);
}
function withClitic(word:string, personIndex:number, lemma:string) {
  const clitic=['me','te','se','nous','vous','se'][personIndex] || 'se';
  const elide = elision(word, lemma);
  if (clitic.endsWith('e') && elide === undefined) return '';
  return clitic.endsWith('e') && elide ? clitic.slice(0,-1)+'’'+word : clitic+' '+word;
}
export function simple(a:Analysis, analytical:boolean, reflexive:boolean, group = 0, tail = '') {
  const groups=new Map<string,Row[]>();
  const forms = [...a.entry[1]];
  // Published by the Académie (9e ed., A9F1701); Morphalou records frisant.
  if(a.entry[0][0]==='frire' && !forms.some(form=>form[0]==='friant')) forms.push(['friant','', '-', 'participle','-','present','-']);
  for(const f of forms) {
    if (!normative(a.entry, f)) continue;
    const idx=person(f);
    let word=f[0];
    if(analytical && f[3]==='indicative' && f[5]==='present'){
      const ending=(group === 1 ? ['e','es','e','ons','ez','ent'] : group === 2 ? ['is','is','it','ons','ez','ent'] : ['s','s','t','ons','ez','ent'])[idx];
      if(ending && word.endsWith(ending)) word=word.slice(0,-ending.length)+'·'+ending;
    }
    if(reflexive && !(f[3]==='participle' && f[5]==='past')){
      if(f[3]==='imperative') word += '-'+({1:'toi',3:'nous',4:'vous'} as Record<number,string>)[idx];
      else word=withClitic(word,idx,a.entry[0][0]);
    }
    if(!word) continue;
    if(tail && !(f[3]==='participle' && f[5]==='past')) word += ' '+tail;
    const label=idx>=0 ? subjects[idx] : describe([f[4],f[2]]);
    add(groups,describe([f[3],f[5]]) || 'Formes', {label:f[3]==='imperative'?describe([f[6],f[2]]):label,word,order:idx,selected:a.matches.includes(f)});
    if(f[3]==='participle' && f[5]==='present') add(groups,'Gérondif présent',{label:'',word:'en '+word,order:0,selected:false});
  }
  return groups;
}
export async function compose(a:Analysis,frame:Frame) {
  const aux=(await analyse(frame.auxiliary)).find(x=>x.entry[0][2]==='Verbe');
  if(!aux) throw Error('Нет парадигмы вспомогательного глагола');
  const groups=new Map<string,Row[]>(), forms=a.entry[1];
  for(const f of aux.entry[1]){
    const title=compoundNames[f[3]+':'+f[5]];
    if(!title) continue;
    const idx=person(f);
    if(!compoundSlot(a.entry,f)) continue;
    const parts=forms.filter(x=>x[3]==='participle' && x[5]==='past' && acceptsParticiple(frame,x,f[2]));
    if(!parts.length) continue;
    let auxiliary=f[0];
    if(frame.reflexive){
      if(f[3]==='imperative'){auxiliary+='-'+({1:'toi',3:'nous',4:'vous'} as Record<number,string>)[idx];}
      else {
      auxiliary=withClitic(auxiliary,idx,frame.auxiliary);
      }
    }
    const words=[...new Set(parts.map(x=>x[0]))];
    const word=auxiliary+' '+words.join(' / ')+(frame.tail?' '+frame.tail:'');
    const row={label:idx>=0 && f[3]!=='imperative'?subjects[idx]:'',word,order:idx,selected:a.compound?.some(match => match.auxiliary === frame.auxiliary && match.form[0] === f[0] && match.form[3] === f[3] && match.form[5] === f[5] && person(match.form) === idx && words.includes(match.participle) && match.reflexive === !!frame.reflexive) ?? false};
    add(groups,title,row);
    if(f[3]==='subjunctive' && f[5]==='imperfect')add(groups,'Conditionnel · passé deuxième forme (littéraire)',row);
    if(f[3]==='participle' && f[5]==='present' && a.entry[0][0]!=='falloir')add(groups,'Gérondif passé',{...row,word:'en '+word});
  }
  return groups;
}
