import { elision, type Frame } from './constructions';
import { person, formUsage, usageLabel, compoundNames, compoundSlot, acceptsParticiple } from './grammar';
import type {Analysis, Entry} from './fr';
import {analyse} from './client';
const labels: Record<string,string> = {indicative:'Indicatif', conditional:'Conditionnel', imperative:'Impératif', subjunctive:'Subjonctif', participle:'Participe', infinitive:'Infinitif', present:'présent', imperfect:'imparfait', future:'futur simple', simplePast:'passé simple', past:'passé', masculine:'masculin', feminine:'féminin', singular:'singulier', plural:'pluriel', firstPerson:'1ʳᵉ pers.', secondPerson:'2ᵉ pers.', thirdPerson:'3ᵉ pers.'};
export function describe(values: string[]) { return values.filter(s=>s && s!=='-').map(s=>labels[s] || s).join(' · '); }
const subjects = ['je','tu','il / elle','nous','vous','ils / elles'];
const subjectForms = [
  [['je','']], [['tu','']], [['il','masculine'],['elle','feminine']],
  [['nous','']], [['vous','']], [['ils','masculine'],['elles','feminine']],
];
const clitics = ['me','te','se','nous','vous','se'];
const imperativeClitics: Readonly<Record<number,string>> = {1:'toi',3:'nous',4:'vous'};
export type Mode = 'affirmative' | 'negative' | 'question';
export interface Row { label:string; word:string; selected:boolean; order:number; phonetic?: [spelling:string, notation:string] }
function add(groups:Map<string,Row[]>,title:string,row:Row) {
  if(!groups.has(title)) groups.set(title,[]);
  groups.get(title)!.push(row);
}
function prefix(word:string, particle:string, lemma:string, initialH?:boolean) {
  if (!word) return '';
  if (!/^(je|que|ne|me|te|se|le|la)$/.test(particle)) return particle+' '+word;
  const joins = elision(word.split(' ',1)[0],lemma,initialH);
  if (joins === undefined) return '';
  return joins ? particle.slice(0,-1)+'’'+word : particle+' '+word;
}

interface Context {
  mode: Mode;
  lemma: string;
  reflexive?: boolean;
  tail?: string;
  initialH?: boolean;
  object?: Frame['object'];
}
function verbalPhrase(form:string[], surface:string, subject:string, context:Context, participle = '', gerund = false) {
  const {mode, lemma, reflexive, tail, initialH, object} = context;
  const idx=person(form), mood=form[3];
  if (mode === 'question' && (!subject || !['indicative','conditional'].includes(mood))) return '';
  if (mood === 'participle' && form[5] === 'past') return mode === 'affirmative' ? surface : '';
  if (object && mood==='imperative' && mode==='affirmative') return '';
  let word=surface;
  if (object) word=prefix(word,object[1]==='plural' ? 'les' : object[0]==='feminine' ? 'la' : 'le',lemma,initialH);
  if (reflexive) {
    if (mood==='imperative' && mode==='affirmative') {
      if (!imperativeClitics[idx]) return '';
      word += '-'+imperativeClitics[idx];
    } else word=prefix(word,clitics[idx] || 'se',lemma,initialH);
  }
  if (!word) return '';
  if (mode==='negative') {
    word=mood==='infinitive' ? 'ne pas '+word : prefix(word,'ne',lemma,initialH);
    if (!word) return '';
    if (mood!=='infinitive') word += ' pas';
  }
  if (participle) word += ' '+participle;
  if (tail && !object) word += ' '+tail;
  if (subject) word=prefix(word,subject,lemma,initialH);
  if (!word) return '';
  if (mood==='subjunctive' && subject) word=prefix(word,'que',lemma,initialH);
  if (mode==='question') word='est-ce '+prefix(word,'que',lemma,initialH)+' ?';
  return gerund ? 'en '+word : word;
}

export function simple(a:Analysis, analytical:boolean, reflexive:boolean, group = 0, tail = '',
                       mode:Mode = 'affirmative', initialH?:boolean, pluralOnly = false, reflexiveImpersonal = false) {
  const groups=new Map<string,Row[]>();
  const lemma=a.entry[0][0];
  const impersonal=a.entry[0][3]==='impersonnel' || lemma==='falloir' || reflexiveImpersonal;
  const context={mode,lemma,reflexive,tail,initialH};
  for(const f of a.entry[1]) {
    const usage = formUsage(a.entry, f);
    if (usage === 'historical' || usage === 'unconfirmed') continue;
    const idx=person(f);
    if (pluralOnly && idx>=0 && idx<3 || reflexiveImpersonal && (idx>=0 && idx!==2 || f[3]==='imperative')) continue;
    let surface=f[0];
    if(analytical && f[3]==='indicative' && f[5]==='present'){
      const ending=(group === 1 ? ['e','es','e','ons','ez','ent'] : group === 2 ? ['is','is','it','ons','ez','ent'] : ['s','s','t','ons','ez','ent'])[idx];
      if(ending && surface.endsWith(ending)) surface=surface.slice(0,-ending.length)+'·'+ending;
    }
    const alternative = subjectForms[idx]?.find(([pronoun])=>pronoun===a.subject)?.[0];
    const subject=f[3]!=='imperative' ? alternative || subjectForms[idx]?.[0][0] || '' : '';
    const word=verbalPhrase(f,surface,subject,context);
    if(!word) continue;
    const label=idx>=0 ? (impersonal && idx===2 ? 'il' : subjects[idx]) : describe([f[4],f[2]]);
    const cellLabel = f[3]==='imperative' ? describe([f[6],f[2]]) : label;
    const readingLabel = [cellLabel, usageLabel[usage]].filter(Boolean).join(' · ');
    const phonetic: Row['phonetic'] = f[7]?.trim() ? [f[0],f[7].trim()] : undefined;
    add(groups,describe([f[3],f[5]]) || 'Formes', {label:readingLabel,word,order:idx,selected:a.matches.includes(f),phonetic});
    if(f[3]==='participle' && f[5]==='present' && !impersonal) {
      add(groups,'Gérondif présent',{label:'',word:'en '+word,order:0,selected:false,phonetic});
    }
  }
  return groups;
}
export async function compose(a:Analysis,frame:Frame,mode:Mode) {
  const aux=(await analyse(frame.auxiliary)).find(x=>x.entry[0][2]==='Verbe');
  if(!aux) throw Error('Нет парадигмы вспомогательного глагола');
  return compound(a,aux.entry,frame,mode);
}
export function compound(a:Analysis,aux:Entry,frame:Frame,mode:Mode = 'affirmative') {
  const groups=new Map<string,Row[]>();
  const parts=a.entry[1].filter(f=>f[3]==='participle' && f[5]==='past');
  const impersonal=frame.impersonal || a.entry[0][3]==='impersonnel' || a.entry[0][0]==='falloir';
  const analysisSubject=impersonal ? 'il' : a.subject;
  const context={...frame,mode,lemma:frame.auxiliary};
  for(const f of aux[1]){
    const title=compoundNames[f[3]+':'+f[5]];
    if(!title) continue;
    const idx=person(f);
    if(!compoundSlot(a.entry,f,frame)) continue;
    const selectedParts=parts.filter(x=>acceptsParticiple(frame,x,f[2]));
    const people=idx<0 || f[3]==='imperative' ? [['','']] : [...subjectForms[idx]].sort(([a],[b])=>
      Number(b===analysisSubject)-Number(a===analysisSubject));
    const variants=people.flatMap(([subject,gender], n)=>{
      if (n>0 && (impersonal || frame.agreement==='none' || frame.object)) return [];
      return selectedParts.flatMap(part=>{
        if (gender && !frame.object && frame.agreement!=='none' && ![gender,'invariable'].includes(part[4])) return [];
        return verbalPhrase(f,f[0],subject,context,part[0]) || [];
      });
    });
    const word=[...new Set(variants)].join(' / ');
    if(!word) continue;
    const label=idx<0 ? '' : f[3]==='imperative' ? describe([f[6],f[2]]) : impersonal ? 'il' : subjects[idx];
    const row={label,word,order:idx,selected:a.compound?.some(match => match.scenario === frame.title && match.form[0] === f[0] && match.form[3] === f[3] && match.form[5] === f[5] && person(match.form) === idx && selectedParts.some(part=>part[0]===match.participle)) ?? false};
    add(groups,title,row);
    if(f[3]==='subjunctive' && f[5]==='imperfect')add(groups,'Conditionnel · passé deuxième forme (littéraire)',row);
    if(f[3]==='participle' && f[5]==='present' && !impersonal) {
      const gerund=[...new Set(selectedParts.map(part=>verbalPhrase(f,f[0],'',context,part[0],true)))].join(' / ');
      add(groups,'Gérondif passé',{...row,word:gerund});
    }
  }
  return groups;
}
