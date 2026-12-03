// Small independent grammar tables, not inferred from arbitrary token endings.
// IDS Grammis: https://grammis.ids-mannheim.de/kontrastive-grammatik/3673
// and https://grammis.ids-mannheim.de/kontrastive-grammatik/3608
import type { GermanAnalysis,GermanForm } from './de';
export const pronounSource='https://grammis.ids-mannheim.de/kontrastive-grammatik/3673';
export const articleSource='https://grammis.ids-mannheim.de/kontrastive-grammatik/3608';
const cases=['NOM','GEN','DAT','ACC'];
const genders=['MASC','FEM','NEUT','PL'];
const source='G';
type Base=Omit<GermanAnalysis,'matches'|'lemmaMatch'|'approximate'>;
const pronouns:Base[]=[
 ['ich','1','SG','','ich meiner mir mich'],['du','2','SG','','du deiner dir dich'],
 ['er','3','SG','MASC','er seiner ihm ihn'],['sie','3','SG','FEM','sie ihrer ihr sie'],
 ['es','3','SG','NEUT','es seiner ihm es'],['wir','1','PL','','wir unser uns uns'],
 ['ihr','2','PL','','ihr euer euch euch'],['sie','3','PL','','sie ihrer ihnen sie'],
 ['Sie','3','PL','','Sie Ihrer Ihnen Sie'],
].map(([lemma,person,number,gender,words])=>({lemma,pos:'PRON',gender,source,grammaticalLabel:lemma==='Sie'?'Вежливая форма · согласование с 3-м лицом мн. ч.':number==='PL'?'Множественное число':'Единственное число',forms:words.split(' ').map((word,i)=>[word,[cases[i],person,number,...(gender?[gender]:[])]])}));
pronouns.push({lemma:'sich',pos:'PRON',gender:'',source,grammaticalLabel:'Возвратное местоимение · 3-е лицо / Sie',forms:[['sich',['DAT','3','SG']],['sich',['ACC','3','SG']],['sich',['DAT','3','PL']],['sich',['ACC','3','PL']]]});
const definite=[['der','die','das','die'],['des','der','des','der'],['dem','der','dem','den'],['den','die','das','die']];
const indefinite=[['','e','','e'],['es','er','es','er'],['em','er','em','en'],['en','e','','e']];
function determiner(lemma:string,title:string,values:string[][]):Base{
 const forms:GermanForm[]=values.flatMap((row,i)=>row.flatMap((f,j)=>f?[[f,[cases[i],genders[j],...(j===3?[]:['SG'])]] as GermanForm]:[]));
 return {lemma,pos:'DET',gender:'',source,grammaticalLabel:title,forms};
}
const articles:Base[]=[determiner('der','Определённый артикль · der / die / das',definite)];
for(const stem of ['ein','kein','mein','dein','sein','ihr','unser','euer','Ihr']){
 const values=indefinite.map(row=>row.map((end,j)=>stem==='ein'&&j===3?'':(stem==='euer'&&end?'eur':stem)+end));
 articles.push(determiner(stem,stem==='ein'?'Неопределённый артикль':stem==='kein'?'Отрицательный артикль':'Притяжательный артикль',values));
}
export function functionWordAnalyses(query:string):GermanAnalysis[]{
 const q=query.normalize('NFC').trim(),lower=q.toLocaleLowerCase('de');
 return [...pronouns,...articles].flatMap(a=>{
   const exact=a.forms.filter(([f])=>f===q);
   const forms=exact.length?exact:a.forms.filter(([f])=>f.toLocaleLowerCase('de')===lower);
   if(!forms.length)return [];
   return [{...a,matches:forms,lemmaMatch:a.lemma===q,approximate:!exact.length}];
 });
}
