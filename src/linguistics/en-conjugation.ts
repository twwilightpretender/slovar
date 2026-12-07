import type {EnglishAnalysis} from './en';

export type EnglishMood='positive'|'negative'|'question';
export type EnglishVoice='active'|'passive';
type Subject={label:string;third:boolean;first:boolean;plural:boolean};
export const englishSubjects:Subject[]=[
 {label:'I',third:false,first:true,plural:false},
 {label:'you',third:false,first:false,plural:true},
 {label:'he / she / it',third:true,first:false,plural:false},
 {label:'we',third:false,first:false,plural:true},
 {label:'they',third:false,first:false,plural:true},
];
export type EnglishTense={id:string;label:string;time:'present'|'past'|'future'|'conditional';aspect:'simple'|'continuous'|'perfect'|'perfectContinuous'};
export const englishTenses:EnglishTense[]=[];
for(const [time,label] of [['present','Present'],['past','Past'],['future','Future'],['conditional','Conditional']] as const){
 for(const [aspect,suffix] of [['simple','Simple'],['continuous','Continuous'],['perfect','Perfect'],['perfectContinuous','Perfect Continuous']] as const){
  englishTenses.push({id:time+'-'+aspect,label:time==='conditional'&&aspect==='simple'?'Conditional':label+' '+suffix,time,aspect});
 }
}
export type FormChoices=Record<string,string>;
export function formChoices(a:EnglishAnalysis):Record<string,string[]>{
 const out:Record<string,string[]>={};
 for(const f of a.forms){
  if(!['BASE','3SG','PST','PP','ING'].includes(f.tag))continue;
  const list=out[f.tag]??(out[f.tag]=[]);
  if(!list.includes(f.form))list.push(f.form);
 }
 return out;
}
type Unit={base:string;third?:string;past?:string;pp?:string;ing?:string;be?:boolean};
const BE:Unit={base:'be',third:'is',past:'was',pp:'been',ing:'being',be:true};
const HAVE:Unit={base:'have',third:'has',past:'had',pp:'had',ing:'having'};
const DO:Unit={base:'do',third:'does',past:'did',pp:'done',ing:'doing'};
function finite(u:Unit,time:'present'|'past',s:Subject){
 if(u.be)return time==='present'?(s.first?'am':s.third?'is':'are'):(s.plural?'were':'was');
 return time==='present'?(s.third?u.third:u.base):u.past;
}
function sentence(subject:string,head:string,tail:string[],mode:EnglishMood){
 const words=mode==='question'?[head[0].toUpperCase()+head.slice(1),subject,...tail]:[subject,head,...(mode==='negative'?['not']:[]),...tail];
 return words.join(' ')+(mode==='question'?'?':'');
}
/** Construct analytic forms only from explicit principal parts. Not a contextual
 * parser, valency classifier, or assertion that a form is idiomatic. */
export function conjugateEnglish(a:EnglishAnalysis,t:EnglishTense,s:Subject,mode:EnglishMood,voice:EnglishVoice,chosen:FormChoices={}):string|undefined{
 if(a.pos!=='V'||(voice==='passive'&&(a.lemma==='be'||(t.aspect==='continuous'&&(t.time==='future'||t.time==='conditional'))||t.aspect==='perfectContinuous')))return;
 const choices=formChoices(a);
 function pick(tag:string){const list=choices[tag];if(!list?.length)return undefined;return list.includes(chosen[tag])?chosen[tag]:list[0];}
 const base=pick('BASE');if(!base)return;
 // Explicitly avoid synthesizing paradigms for defective lexical verbs.
 if(['beware','quoth','methinks','wit'].includes(base))return;
 let unit:Unit=base==='be'?BE:{base,third:pick('3SG'),past:pick('PST'),pp:pick('PP'),ing:pick('ING')};
 const tail:string[]=[];
 function prepend(aux:Unit,form:'pp'|'ing'){
  const value=unit[form];if(!value)return false;tail.unshift(value);unit=aux;return true;
 }
 if(voice==='passive'&&!prepend(BE,'pp'))return;
 if((t.aspect==='continuous'||t.aspect==='perfectContinuous')&&!prepend(BE,'ing'))return;
 if((t.aspect==='perfect'||t.aspect==='perfectContinuous')&&!prepend(HAVE,'pp'))return;
 let head:string|undefined;
 if(t.time==='future'||t.time==='conditional'){head=t.time==='future'?'will':'would';tail.unshift(unit.base);}
 else if(mode!=='positive'&&t.aspect==='simple'&&voice==='active'&&!unit.be){
  head=finite(DO,t.time,s);tail.unshift(unit.base);
 }else head=finite(unit,t.time,s);
 return head?sentence(s.label,head,tail,mode):undefined;
}
