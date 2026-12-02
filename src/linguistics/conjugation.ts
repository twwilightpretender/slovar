import type {Analysis} from './fr';
import {analyse} from './client';
const labels: Record<string,string> = {indicative:'Indicatif', conditional:'Conditionnel', imperative:'Impératif', subjunctive:'Subjonctif', participle:'Participe', infinitive:'Infinitif', present:'présent', imperfect:'imparfait', future:'futur simple', simplePast:'passé simple', past:'passé', masculine:'masculin', feminine:'féminin', singular:'singulier', plural:'pluriel', firstPerson:'1ʳᵉ pers.', secondPerson:'2ᵉ pers.', thirdPerson:'3ᵉ pers.'};
export function describe(values: string[]) { return values.filter(s=>s && s!=='-').map(s=>labels[s] || s).join(' · '); }
function person(f: string[]) {
  return ['firstPerson','secondPerson','thirdPerson'].indexOf(f[6]) + (f[2]==='plural'?3:0);
}
const subjects = ['je','tu','il / elle','nous','vous','ils / elles'];
export interface Row { label:string; word:string; selected:boolean; order:number }
function add(groups:Map<string,Row[]>,title:string,row:Row) {
  if(!groups.has(title)) groups.set(title,[]);
  groups.get(title)!.push(row);
}
function withClitic(word:string, personIndex:number) {
  const clitic=['me','te','se','nous','vous','se'][personIndex] || 'se';
  return clitic.endsWith('e') && /^[aeéêèâîiouœ]/i.test(word) ? clitic.slice(0,-1)+'’'+word : clitic+' '+word;
}
export function simple(a:Analysis, analytical:boolean, reflexive:boolean) {
  const groups=new Map<string,Row[]>();
  for(const f of a.entry[1]) {
    const idx=person(f);
    let word=f[0];
    if(analytical && a.entry[0][0]==='venir' && f[3]==='indicative' && f[5]==='present'){
      const ending=['s','s','t','ons','ez','ent'][idx];
      if(ending && word.endsWith(ending)) word=word.slice(0,-ending.length)+'·'+ending;
    }
    if(reflexive && f[3]!=='participle'){
      if(f[3]==='imperative') word += '-'+({1:'toi',3:'nous',4:'vous'} as Record<number,string>)[idx];
      else word=withClitic(word,idx);
    }
    const label=idx>=0 ? subjects[idx] : describe([f[4],f[2]]);
    add(groups,describe([f[3],f[5]]) || 'Formes', {label:f[3]==='imperative'?describe([f[6],f[2]]):label,word,order:idx,selected:a.matches.includes(f)});
    if(f[3]==='participle' && f[5]==='present') add(groups,'Gérondif présent',{label:'',word:'en '+(reflexive?withClitic(word,-1):word),order:0,selected:false});
  }
  return groups;
}
export const compoundNames:Record<string,string>={'indicative:present':'Indicatif · passé composé','indicative:imperfect':'Indicatif · plus-que-parfait','indicative:simplePast':'Indicatif · passé antérieur','indicative:future':'Indicatif · futur antérieur','subjunctive:present':'Subjonctif · passé','subjunctive:imperfect':'Subjonctif · plus-que-parfait','conditional:present':'Conditionnel · passé','imperative:present':'Impératif · passé','infinitive:-':'Infinitif passé','participle:present':'Participe composé'};
export interface Frame {title:string; auxiliary:string; agreement:'subject'|'none'; reflexive?:boolean; object?:[string,string]}
export function frames(lemma:string,tags:string[]):Frame[] {
  const out:Frame[]=[];
  // Ambiguous homographs require a sense-level link before borrowing flags.
  if(tags.length===1 && tags[0][6]!=='p') {
    if(tags[0][9]==='a') out.push({title:lemma==='sortir'?'sortir quelque chose · avoir':'Avec avoir · sans COD antéposé', auxiliary:'avoir',agreement:'none'});
    if(tags[0][8]==='e') out.push({title:lemma==='sortir'?'sortir de quelque part · être':'Avec être · accord avec le sujet', auxiliary:'être',agreement:'subject'});
  }
  if(['avérer','voir','parler'].includes(lemma)) out.push({title:lemma==='parler'?'se parler · se = complément indirect':lemma==='voir'?'se voir · se = complément direct':'s’avérer · accord avec le sujet',auxiliary:'être',agreement:lemma==='parler'?'none':'subject',reflexive:true});
  if(tags.length===1 && tags[0][6]==='p' && tags[0][8]==='e' && ['souvenir','enfuir'].includes(lemma))
    out.push({title:'Emploi pronominal · accord avec le sujet',auxiliary:'être',reflexive:true,agreement:'subject'});
  return out;
}
export async function compose(a:Analysis,frame:Frame) {
  const aux=(await analyse(frame.auxiliary)).find(x=>x.entry[0][2]==='Verbe');
  if(!aux) throw Error('Нет парадигмы вспомогательного глагола');
  const groups=new Map<string,Row[]>(), forms=a.entry[1];
  for(const f of aux.entry[1]){
    const title=compoundNames[f[3]+':'+f[5]];
    if(!title) continue;
    const idx=person(f);
    if(idx>=0 && (!forms.some(x=>x[3]===f[3] && person(x)===idx) || (a.entry[0][3]==='impersonnel' && idx!==2))) continue;
    const parts=forms.filter(x=>x[3]==='participle' && x[5]==='past' && (frame.object ? x[4]===frame.object[0] && x[2]===frame.object[1] : frame.agreement==='none'?x[2]==='singular' && x[4]==='masculine':idx<0 || x[2]===f[2]));
    if(!parts.length) continue;
    let auxiliary=f[0];
    if(frame.reflexive){
      if(f[3]==='imperative'){auxiliary+='-'+({1:'toi',3:'nous',4:'vous'} as Record<number,string>)[idx];}
      else {
      auxiliary=withClitic(auxiliary,idx);
      }
    }
    const word=auxiliary+' '+[...new Set(parts.map(x=>x[0]))].join(' / ');
    const row={label:idx>=0 && f[3]!=='imperative'?subjects[idx]:'',word,order:idx,selected:false};
    add(groups,title,row);
    if(f[3]==='subjunctive' && f[5]==='imperfect')add(groups,'Conditionnel · passé deuxième forme (littéraire)',row);
    if(f[3]==='participle')add(groups,'Gérondif passé',{...row,word:'en '+word});
  }
  return groups;
}
