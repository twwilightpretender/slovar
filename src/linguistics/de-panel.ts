import type { GermanAnalysis,GermanForm } from './de';
import { esc } from '../ui/render';

const POS={N:'Substantiv · существительное',V:'Verb · глагол',ADJ:'Adjektiv · прилагательное'};
const genders:Record<string,string>={MASC:'мужской',FEM:'женский',NEUT:'средний'};
const labels:Record<string,string>={NOM:'Nominativ',GEN:'Genitiv',DAT:'Dativ',ACC:'Akkusativ',SG:'единственное число',PL:'множественное число',MASC:'мужской род',FEM:'женский род',NEUT:'средний род',IND:'Indikativ',SBJV:'Konjunktiv',IMP:'Imperativ',PRS:'Präsens',PST:'Präteritum',PTCP:'Partizip',NFIN:'Infinitiv',CMPR:'Komparativ',SPRL:'Superlativ','1':'1-е лицо','2':'2-е лицо','3':'3-е лицо',LGSPEC01:'форма с zu'};
const sources:Record<string,string>={U:'UniMorph',M:'MucLex',W:'Wiktionary · проверенные формы'};
const cases=['NOM','GEN','DAT','ACC'];
const subjects=['ich','du','er / sie / es','wir','ihr','sie / Sie'];
const articleMap:Record<string,string[]>={MASC:['der','des','dem','den'],FEM:['die','der','der','die'],NEUT:['das','des','dem','das'],PL:['die','der','den','die']};
function describe(tags:string[]){
  if(tags.includes('PTCP'))return (tags.includes('PST')?'Partizip II':'Partizip I');
  if(tags.includes('SBJV'))return ['Konjunktiv '+(tags.includes('PST')?'II':'I'),...tags.filter(t=>!['SBJV','PRS','PST'].includes(t)).map(t=>labels[t]||t)].join(' · ');
  return tags.map(t=>labels[t]||t.split('+').map(v=>labels[v]||v).join(' / ')).join(' · ');
}
function get(forms:GermanForm[],...tags:string[]){
  return [...new Set(forms.filter(([,ts])=>tags.every(t=>ts.includes(t))).map(([f])=>f))];
}
function cell(forms:string[],matches:Set<string>,prefix=''){
  return forms.length?forms.map(f=>'<span'+(matches.has(f)?' class="de-match"':'')+'>'+(prefix?'<small>'+esc(prefix)+' </small>':'')+esc(f)+'</span>').join('<span class="de-sep"> / </span>'):'<span class="de-missing">—</span>';
}
function table(headers:string[],rows:string[][],label:string){
  return '<table class="de-table" aria-label="'+esc(label)+'"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+esc(r[0])+'</th>'+r.slice(1).map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function block(title:string,html:string){
  const box=document.createElement('details');box.className='de-paradigm';box.open=true;
  const summary=document.createElement('summary');summary.textContent=title;
  const body=document.createElement('div');body.className='de-table-wrap';body.innerHTML=html;box.append(summary,body);return box;
}
export function germanCard(a:GermanAnalysis,word:string,open:()=>void){
  const card=document.createElement('section');card.className='fr-entry de-entry';card.dataset.lemma=a.lemma;
  const article=a.pos==='N'?a.gender.split('+').map(g=>articleMap[g]?.[0]).filter(Boolean).join(' / '):'';
  const matches=new Set(a.matches.map(([f])=>f));
  const subtitle=[POS[a.pos],a.gender.split('+').map(g=>genders[g]).filter(Boolean).join(' / '),sources[a.source]||a.source].filter(Boolean).join(' · ');
  card.innerHTML='<header class="fr-entry-header"><div><h3 lang="de">'+(article?'<small>'+esc(article)+' </small>':'')+esc(a.lemma)+'</h3><p>'+esc(subtitle)+'</p></div><button type="button" class="fr-action">В словарях</button></header>'+
    (a.approximate?'<p class="fr-approx">Совпадение без учёта регистра</p>':'')+
    '<div class="fr-morph" data-profile-section="morphology"><p class="fr-query-label">Форма <span lang="de">'+esc(word)+'</span></p><ul class="fr-readings">'+
    (a.matches.length?a.matches.map(([f,tags])=>'<li class="fr-reading"><strong>'+esc(describe(tags))+'</strong><span class="fr-example" lang="de">'+esc(f)+'</span></li>').join(''):'<li class="fr-reading"><strong>Начальная форма</strong></li>')+'</ul></div>';
  card.querySelector('button')!.onclick=open;
  const paradigm=document.createElement('div');paradigm.dataset.profileSection=a.pos==='V'?'conjugation':'declension';paradigm.className='de-paradigms';
  if(a.pos==='N'){
    const rows=cases.map((c,i)=>[labels[c],cell(get(a.forms,c,'SG'),matches,articleMap[a.gender]?.[i]),cell(get(a.forms,c,'PL'),matches,articleMap.PL[i])]);
    paradigm.append(block('Deklination',table(['Kasus','Singular','Plural'],rows,'Deklination')));
  } else if(a.pos==='ADJ'){
    const rows=cases.map(c=>[labels[c],...['MASC','FEM','NEUT','PL'].map(g=>cell(get(a.forms,c,g),matches))]);
    paradigm.append(block('Deklination · формы источника',table(['Kasus','Maskulin','Feminin','Neutrum','Plural'],rows,'Adjektivdeklination')));
    paradigm.append(block('Komparation',table(['Степень','Форма'],[['Positiv',cell([a.lemma],matches)],['Komparativ',cell(get(a.forms,'CMPR'),matches)],['Superlativ',cell(get(a.forms,'SPRL'),matches)]],'Komparation')));
    const note=document.createElement('p');note.className='fr-note';note.textContent='UniMorph не различает сильный, слабый и смешанный типы в этих записях. Показываются только зафиксированные формы.';paradigm.append(note);
  } else {
    for(const [mood,tense,title] of [['IND','PRS','Indikativ · Präsens'],['IND','PST','Indikativ · Präteritum'],['SBJV','PRS','Konjunktiv I'],['SBJV','PST','Konjunktiv II']]){
      const rows=subjects.map((s,i)=>[s,cell(get(a.forms,mood,tense,i<3?'SG':'PL',String(i%3+1)),matches)]);
      if(a.forms.some(([,ts])=>ts.includes(mood)&&ts.includes(tense)))paradigm.append(block(title,table(['Лицо','Форма'],rows,title)));
    }
    const imp=a.forms.filter(([,ts])=>ts.includes('IMP'));
    if(imp.length)paradigm.append(block('Imperativ',table(['Лицо','Форма'],[['du',cell(get(imp,'SG'),matches)],['ihr',cell(get(imp,'PL'),matches)]],'Imperativ')));
    const nonfinite=[['Infinitiv',cell(get(a.forms,'NFIN').filter(f=>!get(a.forms,'LGSPEC01').includes(f)),matches)],['Infinitiv mit zu',cell(get(a.forms,'NFIN','LGSPEC01'),matches)],['Partizip I',cell(get(a.forms,'PTCP','PRS'),matches)],['Partizip II',cell(get(a.forms,'PTCP','PST'),matches)]];
    paradigm.append(block('Infinitiv und Partizipien',table(['Форма',''],nonfinite,'Infinitiv und Partizipien')));
    if(a.forms.some(([f,t])=>t.includes('IND')&&f.includes(' '))){
      const note=document.createElement('p');note.className='fr-note';note.textContent='Раздельные формы сохранены из источника. Разбор фразы с произвольным порядком слов пока не поддерживается.';paradigm.append(note);
    }
  }
  card.append(paradigm);
  return card;
}
