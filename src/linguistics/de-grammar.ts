import type { GermanAnalysis,GermanForm } from './de';
export type Auxiliary='haben'|'sein';
export type GovernmentRow=[prep:string,casus:string,kind:'argument'|'oblique'|'clause',count:number];
export type WikiAuxRow=[aux:Auxiliary,participle:string,pageid:number,revid:number];
export interface GermanGrammar {source:string;sentences:number;aux:Record<string,Partial<Record<Auxiliary,number>>>;government:Record<string,GovernmentRow[]>;wikiAux?:Record<string,WikiAuxRow[]>}
const ids='https://grammis.ids-mannheim.de/kontrastive-grammatik/4147';
export const adjectiveSource='https://grammis.ids-mannheim.de/kontrastive-grammatik/3500';
export const governmentSource='https://universaldependencies.org/treebanks/de_gsd/';
const verbs=(words:string)=>new Set(words.split(' '));
// Conservative, manually selected common lexical uses. Corpus sein is NOT
// evidence alone: stative passives are frequently miscoded as aux in UD GSD.
const be=verbs('sein werden bleiben gehen kommen ankommen aufstehen aufwachen einschlafen springen abfahren abreisen anreisen aussteigen einsteigen umsteigen einfallen auffallen fallen sterben entstehen vergehen verschwinden erscheinen eintreffen wachsen aufwachsen aufsteigen sinken steigen erkranken gelingen misslingen geschehen passieren begegnen folgen fliehen flüchten reisen verreisen scheitern zurückkommen zurückgehen zurückkehren umkommen untergehen aufgehen aussterben vorankommen vorkommen');
const have=verbs('haben machen arbeiten schlafen lernen lehren lesen schreiben sagen fragen antworten denken nachdenken verstehen begreifen erkennen wissen kennen sehen hören fühlen sprechen reden glauben meinen erklären lieben hassen lachen weinen warten helfen danken vertrauen gedenken bedürfen bestehen gehören brauchen wünschen hoffen fürchten erwarten erinnern betrachten analysieren untersuchen kritisieren argumentieren behaupten bezeichnen beschreiben bedeuten definieren unterscheiden vergleichen übersetzen suchen finden nehmen geben bringen essen trinken kaufen verkaufen öffnen schließen spielen diskutieren studieren erzählen erleben erfahren vergessen verlieren gewinnen entscheiden betrachten benutzen verwenden versuchen schaffen können müssen dürfen sollen wollen mögen lassen tun halten frieren');
const both=verbs('fahren fliegen laufen schwimmen reiten ziehen reißen zerbrechen schmelzen trocknen stoßen umziehen');
const regional=verbs('stehen liegen sitzen');
export interface AuxChoice {aux:Auxiliary; label:string;source:string;participles?:string[]}
export function auxiliaries(a:GermanAnalysis):AuxChoice[]{
 const w=a.lemma, known=(aux:Auxiliary,label:string):AuxChoice=>({aux,label,source:ids});
 const sourceRows=a.wikiAux||[];
 const choices=new Map<string,AuxChoice>();
 for(const [aux,part,,revision] of sourceRows){
   const key=aux+':'+revision;
   const label=regional.has(w)?(aux==='haben'?'обычно на севере Германии':'юг Германии, Австрия, Швейцария'):'Wiktionary · зафиксированная пара «вспомогательный глагол + причастие»';
   const current=choices.get(key)||{aux,label,source:'https://de.wiktionary.org/?oldid='+revision,participles:[]};
   if(!current.participles!.includes(part))current.participles!.push(part);
   choices.set(key,current);
 }
 if(choices.size)return [...choices.values()].sort((a,b)=>a.aux.localeCompare(b.aux));
 if(regional.has(w))return [known('haben','обычно на севере Германии'),known('sein','юг Германии, Австрия, Швейцария')];
 if(both.has(w))return [known('haben','в зависимости от употребления'),known('sein','в зависимости от употребления')];
 if(be.has(w))return [known('sein','засвидетельствованное распространённое употребление')];
 if(have.has(w))return [known('haben','засвидетельствованное распространённое употребление')];
 const n=a.aux?.haben||0;
 return n>=2?[{aux:'haben',label:'UD German GSD · '+n+' наблюдений с haben',source:governmentSource}]:[];
}
const persons=['ich','du','er / sie / es','wir','ihr','sie / Sie'];
export const dePersons=persons;
const auxForms:Record<Auxiliary,{present:string[];past:string[];ki:string[];kii:string[]}>={
 haben:{present:'habe hast hat haben habt haben'.split(' '),past:'hatte hattest hatte hatten hattet hatten'.split(' '),ki:'habe habest habe haben habet haben'.split(' '),kii:'hätte hättest hätte hätten hättet hätten'.split(' ')},
 sein:{present:'bin bist ist sind seid sind'.split(' '),past:'war warst war waren wart waren'.split(' '),ki:'sei seist sei seien seiet seien'.split(' '),kii:'wäre wärest wäre wären wäret wären'.split(' ')}
};
const future='werde wirst wird werden werdet werden'.split(' ');
export interface CompoundTable {title:string;forms:string[][];choice?:AuxChoice;passive?:boolean}
export function compounds(a:GermanAnalysis):CompoundTable[]{
 if(a.pos!=='V')return [];
 const rows:CompoundTable[]=[];
 const enabled=persons.map((_,i)=>a.forms.some(([,t])=>t.includes('IND')&&t.includes('PRS')&&t.includes(i<3?'SG':'PL')&&t.includes(String(i%3+1))));
 const infinitives=[...new Set(a.forms.filter(([,t])=>t.includes('NFIN')&&!t.includes('LGSPEC01')).map(([f])=>f))];
 const parts=[...new Set(a.forms.filter(([f,t])=>t.includes('PTCP')&&t.includes('PST')&&!(a.lemma==='werden'&&f==='worden')).map(([f])=>f))];
 const generate=(title:string,first:string[],tails:string[],choice?:AuxChoice)=>rows.push({title,choice,forms:first.map((f,i)=>enabled[i]?tails.map(t=>f+' '+t):[])});
 if(infinitives.length)generate('Futur I',future,infinitives);
 if(!parts.length)return rows;
 // Subject-bearing werden-passive patterns only for corpus-attested participles.
 const attested=parts.filter(p=>(a.passive?.[p.toLocaleLowerCase('de')]||0)>=2);
 if(attested.length){
   const pass=(title:string,first:string[],tails:string[])=>rows.push({title,passive:true,forms:first.map(f=>tails.map(t=>f+' '+t))});
   pass('Vorgangspassiv · Präsens',future,attested);
   pass('Vorgangspassiv · Präteritum','wurde wurdest wurde wurden wurdet wurden'.split(' '),attested);
   pass('Vorgangspassiv · Perfekt',auxForms.sein.present,attested.map(p=>p+' worden'));
   pass('Vorgangspassiv · Plusquamperfekt',auxForms.sein.past,attested.map(p=>p+' worden'));
   pass('Vorgangspassiv · Futur I',future,attested.map(p=>p+' werden'));
 }
 for(const choice of auxiliaries(a)){
   const aux=choice.aux,forms=auxForms[aux];
   const accepted=choice.participles?parts.filter(p=>choice.participles!.includes(p)):parts;
   if(!accepted.length)continue;
   generate('Perfekt',forms.present,accepted,choice);
   generate('Plusquamperfekt',forms.past,accepted,choice);
   generate('Futur II',future,accepted.map(p=>p+' '+aux),choice);
   generate('Konjunktiv I · Perfekt',forms.ki,accepted,choice);
   generate('Konjunktiv II · Vergangenheit',forms.kii,accepted,choice);
 }
 return rows;
}
const strong=[['er','e','es','e'],['en','er','en','er'],['em','er','em','en'],['en','e','es','e']];
const weak=[['e','e','e','en'],['en','en','en','en'],['en','en','en','en'],['en','e','e','en']];
const mixed=[['er','e','es','en'],['en','en','en','en'],['en','en','en','en'],['en','e','es','en']];
export const deCases=['NOM','GEN','DAT','ACC'];
export const deGenders=['MASC','FEM','NEUT','PL'];
// Infer a stem only if all 16 strong slots match the actual source forms.
export function adjectiveStems(forms:GermanForm[]){
 const candidates=forms.filter(([f,t])=>f.endsWith('er')&&t.includes('NOM')&&t.includes('MASC')&&t.includes('SG')).map(([f])=>f.slice(0,-2));
 return [...new Set(candidates)].filter(stem=>stem&&deCases.every((c,i)=>deGenders.every((g,j)=>forms.some(([f,t])=>f===stem+strong[i][j]&&t.includes(c)&&t.includes(g)&&(g==='PL'||t.includes('SG'))))));
}
export function adjectiveTables(a:GermanAnalysis){
 const stems=adjectiveStems(a.forms);
 if(!stems.length)return [];
 return [{title:'Stark · без артикля',endings:strong},{title:'Schwach · с der / die / das',endings:weak},{title:'Gemischt · с ein / kein',endings:mixed}].map(({title,endings})=>({title,forms:endings.map(row=>row.map(ending=>stems.map(stem=>stem+ending)))}));
}
export type PracticalPattern=[pattern:string,note:string];
const patterns:Record<string,PracticalPattern[]>={
 warten:[['auf jemanden / etwas warten','auf + Akkusativ · ждать кого-либо / чего-либо · Wir warten auf den Lehrer.']],
 helfen:[['jemandem helfen','Dativ · помогать кому-либо · Ich helfe dem Schüler.'],['jemandem bei etwas helfen','Dativ + bei + Dativ · помогать в чём-либо']],
 antworten:[['jemandem auf etwas antworten','Dativ + auf + Akkusativ · отвечать кому-либо на что-либо · Ich antworte dem Lehrer auf seine Frage.']],
 anrufen:[['jemanden anrufen','Akkusativ · звонить кому-либо · Ich rufe den Lehrer an.']],
 zuhören:[['jemandem zuhören','Dativ · слушать кого-либо · Ich höre dem Lehrer zu.']],
 überzeugen:[['jemanden von etwas überzeugen','Akkusativ + von + Dativ · убеждать кого-либо в чём-либо · Sie überzeugt den Rat von ihrem Plan.']],
 gefallen:[['jemandem gefallen','Dativ · нравиться кому-либо · Die Bücher gefallen ihm.']],
 gehören:[['jemandem gehören','Dativ · принадлежать кому-либо · Das Buch gehört dem Lehrer.']],
 erreichen:[['jemanden erreichen','Akkusativ · связаться с кем-либо · Ich erreiche den Arzt telefonisch.']],
 erklären:[['jemandem etwas erklären','Dativ + Akkusativ · объяснять кому-либо что-либо · Sie erklärt dem Kind den Satz.']],
 rechnen:[['mit etwas rechnen','mit + Dativ · ожидать чего-либо · Wir rechnen mit einer Verspätung.']],
 teilnehmen:[['an etwas teilnehmen','an + Dativ · участвовать в чём-либо']],
 danken:[['jemandem für etwas danken','Dativ + für + Akkusativ · благодарить за что-либо']],
 folgen:[['jemandem / etwas folgen','Dativ · следовать за кем-либо / чем-либо']],
 vertrauen:[['jemandem / etwas vertrauen','Dativ · доверять кому-либо / чему-либо']],
 gedenken:[['jemandes / einer Sache gedenken','Genitiv · чтить память, вспоминать']],
 bedürfen:[['einer Sache bedürfen','Genitiv · нуждаться в чём-либо']],
 denken:[['an jemanden / etwas denken','an + Akkusativ · думать о ком-либо / чём-либо'],['denken, dass …','придаточное с dass']],
 nachdenken:[['über etwas nachdenken','über + Akkusativ · размышлять над чем-либо']],
 bestehen:[['aus etwas bestehen','aus + Dativ · состоять из чего-либо'],['in etwas bestehen','in + Dativ · заключаться в чём-либо'],['auf etwas bestehen','auf + Dativ · настаивать на чём-либо'],['etwas bestehen','Akkusativ · выдержать, сдать']],
 abhängen:[['von jemandem / etwas abhängen','von + Dativ · зависеть от кого-либо / чего-либо']],
 erinnern:[['jemanden an etwas erinnern','Akkusativ + an + Akkusativ · напоминать'],['sich an etwas erinnern','an + Akkusativ · вспоминать']],
 sprechen:[['mit jemandem sprechen','mit + Dativ · говорить с кем-либо'],['über etwas sprechen','über + Akkusativ · говорить о чём-либо'],['von etwas sprechen','von + Dativ · говорить о чём-либо']],
 fragen:[['jemanden nach etwas fragen','Akkusativ + nach + Dativ · спрашивать кого-либо о чём-либо · Ich frage den Lehrer nach dem Termin.']],
 bitten:[['jemanden um etwas bitten','Akkusativ + um + Akkusativ · просить']],
 zweifeln:[['an etwas zweifeln','an + Dativ · сомневаться в чём-либо']],
 glauben:[['jemandem glauben','Dativ · верить кому-либо · Ich glaube dir.'],['an jemanden / etwas glauben','an + Akkusativ · верить в кого-либо или во что-либо · Ich glaube an dich.']],
 hoffen:[['auf etwas hoffen','auf + Akkusativ · надеяться на что-либо'],['hoffen, dass …','придаточное с dass']],
 interessieren:[['sich für etwas interessieren','für + Akkusativ · интересоваться']],
 beziehen:[['sich auf etwas beziehen','auf + Akkusativ · относиться к чему-либо']],
 beschäftigen:[['sich mit etwas beschäftigen','mit + Dativ · заниматься чем-либо']],
 verfügen:[['über etwas verfügen','über + Akkusativ · располагать чем-либо']],
 unterscheiden:[['etwas von etwas unterscheiden','Akkusativ + von + Dativ · отличать'],['sich von etwas unterscheiden','von + Dativ · отличаться']],
 vergleichen:[['etwas mit etwas vergleichen','Akkusativ + mit + Dativ · сравнивать']],
 beruhen:[['auf etwas beruhen','auf + Dativ · основываться на чём-либо']],
 beitragen:[['zu etwas beitragen','zu + Dativ · способствовать']],
 leiden:[['an etwas leiden','an + Dativ · страдать заболеванием'],['unter etwas leiden','unter + Dativ · страдать от чего-либо']],
 verzichten:[['auf etwas verzichten','auf + Akkusativ · отказываться от чего-либо']],
 zustimmen:[['jemandem / etwas zustimmen','Dativ · соглашаться']],
 widersprechen:[['jemandem / etwas widersprechen','Dativ · возражать']]
};
export function practicalGovernment(lemma:string):PracticalPattern[]{return Object.hasOwn(patterns,lemma)?patterns[lemma]:[];}
