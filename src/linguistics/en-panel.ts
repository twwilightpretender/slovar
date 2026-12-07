import {englishConjugation} from './en-conjugation-panel';
import type {EnglishAnalysis,EnglishForm} from './en';
import {englishPos} from './en';
import {esc} from '../ui/render';
const labels:Record<string,string>={BASE:'Base form · начальная форма',SG:'Singular · единственное число',PL:'Plural · множественное число',POS:'Positive · положительная степень',CMPR:'Comparative · сравнительная степень',SPRL:'Superlative · превосходная степень','3SG':'Present Simple · 3-е лицо, ед. число',ING:'-ing form · причастие / герундий',PST:'Past Simple · прошедшее время',PP:'Past Participle · причастие II',PRS1:'Present Simple · I',PRSOTHER:'Present Simple · you / we / they',PST13:'Past Simple · I / he / she / it',PSTOTHER:'Past Simple · you / we / they',IRREALIS:'Irrealis · were',MODAL:'Модальная форма',MODAL_ALT:'Связанная модальная форма (не только прошедшее)',SUBJ:'Subject · субъектная форма',OBJ:'Object · объектная форма',POSSDET:'Possessive determiner · перед существительным',POSS:'Possessive pronoun · самостоятельная форма',REFL:'Reflexive · возвратная форма'};
const sources={A:'AGID',U:'UniMorph',C:'Стандартная грамматическая парадигма'};
function describe(a:EnglishAnalysis,tag:string){
 if(tag==='BASE'&&a.pos==='V')return a.lemma==='be'?'Infinitive / imperative / subjunctive':'Base form · infinitive / imperative / subjunctive / present (кроме 3-го лица ед. числа)';
 return labels[tag]||tag;
}
function form(f:EnglishForm,matched:boolean){
 return '<span lang="en"'+(matched?' class="de-match"':'')+'>'+esc(f.form)+'</span>'+(f.note?'<small class="en-variant"> ('+esc(f.note)+')</small>':'')+'<small class="en-source"> '+esc(sources[f.source])+'</small>';
}
export function englishCard(a:EnglishAnalysis,word:string,open:()=>void){
 const card=document.createElement('section');card.className='fr-entry en-entry';card.dataset.lemma=a.lemma;card.dataset.pos=a.pos;
 const source=[...new Set(a.forms.map(f=>sources[f.source]))].join(' / ');
 card.innerHTML='<header class="fr-entry-header"><div><h3 lang="en">'+esc(a.lemma)+'</h3><p>'+esc(englishPos[a.pos]+' · '+source)+'</p></div><button type="button" class="fr-action">В словарях</button></header>'+
 (a.approximate?'<p class="fr-approx">Совпадение без учёта регистра</p>':'')+
 '<div class="fr-morph" data-profile-section="morphology"><p class="fr-query-label">Форма <span lang="en">'+esc(word)+'</span></p><ul class="fr-readings">'+
 (a.matches.length?a.matches.map(f=>'<li class="fr-reading"><div><strong>'+esc(describe(a,f.tag))+'</strong>'+(f.note?'<small>'+esc(f.note)+'</small>':'')+'</div><span class="fr-example" lang="en">'+esc(f.form)+'</span></li>').join(''):'<li class="fr-reading"><strong>Лемма</strong></li>')+'</ul></div>';
 card.querySelector('button')!.onclick=open;
 const paradigm=document.createElement('div');paradigm.className='de-paradigms';paradigm.dataset.profileSection=a.pos==='V'||a.pos==='MODAL'?'conjugation':'declension';
 const keys=a.pos==='V'?(a.lemma==='be'?['BASE','PRS1','3SG','PRSOTHER','PST13','PSTOTHER','IRREALIS','PP','ING']:['BASE','3SG','PST','PP','ING']):a.pos==='N'?['SG','PL']:a.pos==='PRON'?['SUBJ','OBJ','POSSDET','POSS','REFL','SG','PL'].filter(t=>a.forms.some(f=>f.tag===t)):a.pos==='MODAL'?['MODAL','MODAL_ALT'].filter(t=>a.forms.some(f=>f.tag===t)):a.pos==='DET'?['BASE']:['POS','CMPR','SPRL'];
 const title=a.pos==='V'?'Основные формы глагола':a.pos==='N'?'Число':a.pos==='PRON'?'Формы местоимения':a.pos==='DET'?'Артикль':a.pos==='MODAL'?'Модальные формы':'Степени сравнения';
 const rows=keys.map(t=>'<tr><th scope="row">'+esc(describe(a,t))+'</th><td>'+ (a.forms.filter(f=>f.tag===t).map(f=>form(f,a.matches.includes(f))).join('<span class="de-sep"> / </span>')||'<span class="de-missing">—</span>')+'</td></tr>');
 paradigm.innerHTML='<details class="de-paradigm" open><summary>'+esc(title)+'</summary><div class="de-table-wrap"><table class="de-table" aria-label="'+esc(title)+'"><thead><tr><th scope="col">Категория</th><th scope="col">Форма · источник</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div></details><p class="fr-note">— означает отсутствие формы в источнике, а не невозможность её употребления. Варианты могут зависеть от значения; разбор не учитывает контекст.</p>';
 if(a.pos==='V')paradigm.append(englishConjugation(a));
 card.append(paradigm);
 return card;
}
