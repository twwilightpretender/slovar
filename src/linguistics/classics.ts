import {classicPackages} from './classics-package';
import {thematic} from './thematic';
import {attic} from './attic';
import type {ReaderLemma} from './languages';

type Language=keyof typeof classicPackages;
export interface ClassicalData {version?:number;index:string[];entries:string[];tags:string[]}
type Reading={form:string;tags:string};
export interface ClassicalAnalysis {
 lemma:string;pos:string;forms:Reading[];matches:Reading[];approximate:boolean;supplement:boolean;source:string;related?:string;enclitic?:'que';
}
// Contextual grave and extra acute before an enclitic (also before a final
// consonant). Keep primary accents and breathings for ranking.
const spelling=(s:string)=>s.trim().toLowerCase().replace(/ς/g,'σ')
 .replace(/([\p{Script=Greek}])['’ʼ᾽]$/u,'$1\u0313').normalize('NFD')
 .replace(/\u0300/g,'\u0301').replace(/([\u0301\u0342][^\u0301\u0342]+)\u0301(?=[βγδζθκλμνξπρστφχψ]*$)/u,'$1').normalize('NFC');
const fold=(s:string)=>spelling(s).normalize('NFD').replace(/\p{M}/gu,'');

// Small, separate reference tables for common verbs missing in UniMorph.
// The order within a row is 1/2/3 singular, then 1/2/3 plural.
const infinitives:Record<Language,Record<string,string>>={
 la:{'sum':'esse','amō':'amāre','legō':'legere','dīcō':'dīcere','faciō':'facere','videō':'vidēre',
     'scrībō':'scrībere','habeō':'habēre','possum':'posse','veniō':'venīre','agō':'agere'},
 grc:{'εἰμί':'εἶναι','λαμβάνω':'λαμβάνειν','λύω':'λύειν','λέγω':'λέγειν','γράφω':'γράφειν',
      'ἔχω':'ἔχειν','γίγνομαι':'γίγνεσθαι','ἀκούω':'ἀκούειν','βλέπω':'βλέπειν'},
};
const verbs:Record<Language,[string,string,string][]>={
 la:[
  ['sum','IND;ACT;PRS','sum es est sumus estis sunt'],
  ['sum','IND;ACT;PST;IPFV','eram erās erat erāmus erātis erant'],
  ['sum','IND;ACT;PST;PFV','fuī fuistī fuit fuimus fuistis fuērunt'],
  ['sum','IND;ACT;FUT','erō eris erit erimus eritis erunt'],
  ['amō','IND;ACT;PRS','amō amās amat amāmus amātis amant'],
  ['amō','IND;ACT;PST;IPFV','amābam amābās amābat amābāmus amābātis amābant'],
  ['amō','IND;ACT;PST;PFV','amāvī amāvistī amāvit amāvimus amāvistis amāvērunt'],
  ['legō','IND;ACT;PRS','legō legis legit legimus legitis legunt'],
  ['legō','IND;ACT;PST;PFV','lēgī lēgistī lēgit lēgimus lēgistis lēgērunt'],
  ['dīcō','IND;ACT;PRS','dīcō dīcis dīcit dīcimus dīcitis dīcunt'],
  ['dīcō','IND;ACT;PST;PFV','dīxī dīxistī dīxit dīximus dīxistis dīxērunt'],
  ['faciō','IND;ACT;PRS','faciō facis facit facimus facitis faciunt'],
  ['faciō','IND;ACT;PST;PFV','fēcī fēcistī fēcit fēcimus fēcistis fēcērunt'],
  ['videō','IND;ACT;PRS','videō vidēs videt vidēmus vidētis vident'],
  ['videō','IND;ACT;PST;PFV','vīdī vīdistī vīdit vīdimus vīdistis vīdērunt'],
  ['scrībō','IND;ACT;PRS','scrībō scrībis scrībit scrībimus scrībitis scrībunt'],
  ['scrībō','IND;ACT;PST;PFV','scrīpsī scrīpsistī scrīpsit scrīpsimus scrīpsistis scrīpsērunt'],
  ['habeō','IND;ACT;PRS','habeō habēs habet habēmus habētis habent'],
  ['habeō','IND;ACT;PST;PFV','habuī habuistī habuit habuimus habuistis habuērunt'],
  ['possum','IND;ACT;PRS','possum potes potest possumus potestis possunt'],
  ['possum','IND;ACT;PST;PFV','potuī potuistī potuit potuimus potuistis potuērunt'],
  ['veniō','IND;ACT;PRS','veniō venīs venit venīmus venītis veniunt'],
  ['veniō','IND;ACT;PST;PFV','vēnī vēnistī vēnit vēnimus vēnistis vēnērunt'],
  ['agō','IND;ACT;PRS','agō agis agit agimus agitis agunt'],
  ['agō','IND;ACT;PST;PFV','ēgī ēgistī ēgit ēgimus ēgistis ēgērunt'],
 ],
 grc:[
  ['εἰμί','IND;ACT;PRS','εἰμί εἶ ἐστί ἐσμέν ἐστέ εἰσί'],
  ['λαμβάνω','IND;ACT;PRS','λαμβάνω λαμβάνεις λαμβάνει λαμβάνομεν λαμβάνετε λαμβάνουσι'],
  ['λαμβάνω','IND;ACT;AOR','ἔλαβον ἔλαβες ἔλαβε ἐλάβομεν ἐλάβετε ἔλαβον'],
  ['λύω','IND;ACT;PRS','λύω λύεις λύει λύομεν λύετε λύουσι'],
  ['λύω','IND;ACT;AOR','ἔλυσα ἔλυσας ἔλυσε ἐλύσαμεν ἐλύσατε ἔλυσαν'],
  ['λέγω','IND;ACT;PRS','λέγω λέγεις λέγει λέγομεν λέγετε λέγουσι'],
  ['λέγω','IND;ACT;AOR','εἶπον εἶπες εἶπε εἴπομεν εἴπετε εἶπον'],
  ['γράφω','IND;ACT;PRS','γράφω γράφεις γράφει γράφομεν γράφετε γράφουσι'],
  ['γράφω','IND;ACT;AOR','ἔγραψα ἔγραψας ἔγραψε ἐγράψαμεν ἐγράψατε ἔγραψαν'],
  ['ἔχω','IND;ACT;PRS','ἔχω ἔχεις ἔχει ἔχομεν ἔχετε ἔχουσι'],
  ['ἔχω','IND;ACT;AOR','ἔσχον ἔσχες ἔσχε ἔσχομεν ἔσχετε ἔσχον'],
  ['γίγνομαι','IND;MID;PRS','γίγνομαι γίγνῃ γίγνεται γιγνόμεθα γίγνεσθε γίγνονται'],
  ['γίγνομαι','IND;MID;AOR','ἐγενόμην ἐγένου ἐγένετο ἐγενόμεθα ἐγένεσθε ἐγένοντο'],
  ['ἀκούω','IND;ACT;PRS','ἀκούω ἀκούεις ἀκούει ἀκούομεν ἀκούετε ἀκούουσι'],
  ['βλέπω','IND;ACT;PRS','βλέπω βλέπεις βλέπει βλέπομεν βλέπετε βλέπουσι'],
 ],
};
function supplement(lang:Language){
 const byLemma=new Map<string,Reading[]>();
 for(const [lemma,tense,row] of verbs[lang]){
  const forms=byLemma.get(lemma)??[];
  row.split(' ').forEach((form,i)=>{
   const tags=tense+';'+(i%3+1)+';'+(i<3?'SG':'PL');
   forms.push({form,tags});
   if(lang==='grc'&&(form.endsWith('σι')||form==='εἰσί'||form==='ἐστί'||(i===2&&form.endsWith('ε'))))forms.push({form:form+'ν',tags});
  });
  byLemma.set(lemma,forms);
 }
 return Array.from(byLemma,([lemma,forms])=>({lemma,pos:'V',supplement:true,
  forms:[...forms,{form:infinitives[lang][lemma],tags:lemma==='γίγνομαι'?'NFIN;MID;PRS':'NFIN;ACT;PRS'}]}));
}
// Attic singular and plural. Only fill attested slots; a slash separates alternatives.
function nominal(lemma:string,pos:string,gender:string,row:string){
 const cases=['NOM','GEN','DAT','ACC'];
 const forms=row.split(' ').flatMap((slot,i)=>slot.split('/').map(form=>({
  form,tags:[cases[i%4],i<4?'SG':'PL',gender].join(';'),
 })));
 return {lemma,pos,forms,supplement:true};
}
const extra={la:[...supplement('la'),
 // The marked relative pronoun and Vergil's adjective would otherwise
 // have only an unrelated imperative (quī) or no marked reading.
 {lemma:'quī',pos:'PRON',supplement:true,forms:[
  {form:'quī',tags:'NOM;MASC;SG'},{form:'quī',tags:'NOM;MASC;PL'},
 ]},
 {lemma:'Lāvīnius',pos:'ADJ',supplement:true,forms:[
  {form:'Lāvīnia',tags:'NOM;FEM;SG'},{form:'Lāvīnia',tags:'VOC;FEM;SG'},
  {form:'Lāvīnia',tags:'NOM;NEUT;PL'},{form:'Lāvīnia',tags:'ACC;NEUT;PL'},{form:'Lāvīnia',tags:'VOC;NEUT;PL'},
  {form:'Lāvīniā',tags:'ABL;FEM;SG'},
 ]},
 // Lewis & Short give the contracted adverb its own lookup under valdē.
 {lemma:'valdē',pos:'ADV',supplement:true,forms:[{form:'valdē',tags:'ADV'}]},
],grc:[...supplement('grc'),
 nominal('ὁ','ART','MASC','ὁ τοῦ τῷ τόν οἱ τῶν τοῖς τούς'),
 nominal('ὁ','ART','FEM','ἡ τῆς τῇ τήν αἱ τῶν ταῖς τάς'),
 nominal('ὁ','ART','NEUT','τό τοῦ τῷ τό τά τῶν τοῖς τά'),
 nominal('εἰμί','V.PTCP','PRS;ACT;MASC','ὤν ὄντος ὄντι ὄντα ὄντες ὄντων οὖσι/οὖσιν ὄντας'),
 nominal('εἰμί','V.PTCP','PRS;ACT;FEM','οὖσα οὔσης οὔσῃ οὖσαν οὖσαι οὐσῶν οὔσαις οὔσας'),
 nominal('εἰμί','V.PTCP','PRS;ACT;NEUT','ὄν ὄντος ὄντι ὄν ὄντα ὄντων οὖσι/οὖσιν ὄντα'),
 nominal('πόλις','N','FEM','πόλις πόλεως πόλει πόλιν πόλεις πόλεων πόλεσι/πόλεσιν πόλεις'),
 nominal('ψυχή','N','FEM','ψυχή ψυχῆς ψυχῇ ψυχήν ψυχαί ψυχῶν ψυχαῖς ψυχάς'),
 nominal('θεός','N','MASC','θεός θεοῦ θεῷ θεόν θεοί θεῶν θεοῖς θεούς'),
 nominal('ὄρος','N','NEUT','ὄρος ὄρους ὄρει ὄρος ὄρη ὀρῶν ὄρεσι/ὄρεσιν ὄρη'),
]};

const latinKey=(s:string)=>fold(s).replace(/v/g,'u').replace(/j/g,'i').replace(/æ/g,'ae').replace(/œ/g,'oe');
for(const paradigm of [...thematic(),...attic()]){
 const old=extra.grc.find(e=>e.pos===paradigm.pos&&e.lemma===paradigm.lemma);
 if(!old)extra.grc.push(paradigm);
 else for(const r of paradigm.forms)if(!old.forms.some(f=>r.form===f.form&&r.tags===f.tags))old.forms.push(r);
}
const extraIndex=new Map<string,(typeof extra.grc)[number][]>();
for(const lang of ['la','grc'] as const)for(const e of extra[lang]){
 const key=lang==='la'?latinKey:fold;
 for(const form of new Set([key(e.lemma),...e.forms.map(r=>key(r.form))])){
  extraIndex.set(lang+form,[...extraIndex.get(lang+form)??[],e]);
 }
}
export function classicalLookup(data:ClassicalData,lang:Language,query:string):ClassicalAnalysis[]{
 const whole=lookup(data,lang,query);
 const text=query.trim();
 // Prefer whole-word analyses (e.g. quisque). Only try a single -que
 // boundary, and require a real inflected form rather than just a lemma.
 if(whole.length||lang!=='la'||!/^([\p{Script=Latin}]\p{M}*){3,100}que$/iu.test(text))return whole;
 return lookup(data,lang,text.slice(0,-3)).filter(a=>a.matches.length>0)
  .map(a=>({...a,enclitic:'que'}));
}
function lookup(data:ClassicalData,lang:Language,query:string):ClassicalAnalysis[]{
 const key=lang==='la'&&data.version===2?latinKey:fold;
 const q=key(query),prefix=q+'\t';
 if(!q||q.length>256)return [];
 let lo=0,hi=data.index.length;
 while(lo<hi){
  const mid=(lo+hi)>>>1;
  if(data.index[mid]<prefix)lo=mid+1;else hi=mid;
 }
 const line=data.index[lo];
 const ids=line?.startsWith(prefix)?line.slice(prefix.length).split(','):[];
 const entries=ids.map(id=>{
  const [lemma,label,...parts]=data.entries[Number(id)].split('|');
  const [pos,origin]=label.split('@');
  const source=origin==='L'?'LatInfLexi':origin==='P'?'Perseus AGLDT':'UniMorph';
  const forms=parts.map(part=>{
   const [form,tag]=part.split(':');
   return {form,tags:data.tags[Number(tag)]};
  });
  // Keep the corpus head intact. Expose a separate dictionary link for suppletion.
  const related=lang==='grc'&&(pos==='V'||pos==='V.PTCP')?
   (lemma==='εἶδον'?'ὁράω':lemma==='εἶπον'?'λέγω':undefined):undefined;
  return {lemma,pos,forms,supplement:false,source,related};
 });
 const found:ClassicalAnalysis[]=[];
 const extras=extraIndex.get(lang+(lang==='la'?latinKey(query):q))??[];
 for(const entry of [...extras.map(e=>({...e,source:'Platinum Dict'})),...entries]){
  const matches=entry.forms.filter(r=>key(r.form)===q);
  if(!matches.length&&key(entry.lemma)!==q)continue;
  const exact=matches.filter(r=>spelling(r.form)===spelling(query));
  // Keep the alternative long vowels/accents visible, explicitly labelled.
  if(exact.length)found.push({...entry,matches:exact,approximate:false});
  const variants=matches.filter(r=>!exact.includes(r));
  if(variants.length||!matches.length)found.push({...entry,matches:variants,approximate:!!variants.length||spelling(query)!==spelling(entry.lemma)});
 }
 return found.sort((a,b)=>Number(a.approximate)-Number(b.approximate)||Number(!a.matches.length)-Number(!b.matches.length));
}

export function classicalModule(lang:Language){
 const pack=classicPackages[lang];
 let cached:{hash:string;value:Promise<ClassicalData>}|undefined;
 async function analyse(base:string,word:string){
  const active=await pack.release(base);
  if(!active)return;
  if(cached?.hash!==active.hash){
   const value=pack.read(base,active);
   cached={hash:active.hash,value};
   value.catch(()=>{if(cached?.value===value)cached=undefined;});
  }
  return classicalLookup(await cached.value,lang,word);
 }
 async function lemmas(base:string,word:string):Promise<ReaderLemma[]|undefined>{
  const analyses=await analyse(base,word);
  if(!analyses)return;
  const groups=new Map<string,Set<string>>();
  for(const a of analyses){
   const group=groups.get(a.lemma)??new Set<string>();
   group.add(a.pos);groups.set(a.lemma,group);
   if(a.related&&!groups.has(a.related))groups.set(a.related,new Set(['V']));
  }
  return Array.from(groups,([lemma,tags])=>({lemma,categories:[...tags]}));
 }
 return {analyse,lemmas};
}
