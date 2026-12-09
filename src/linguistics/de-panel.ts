import {tr} from '../ui/locale';
import type { GermanAnalysis,GermanForm } from './de';
import { esc } from '../ui/render';
import { adjectiveTables,adjectiveSource,compounds,practicalGovernment,governmentSource } from './de-grammar';
import { pronounSource,articleSource } from './de-function-words';

const POS={N:tr('Substantiv · существительное'),V:tr('Verb · глагол'),ADJ:tr('Adjektiv · прилагательное'),PRON:tr('Pronomen · местоимение'),DET:tr('Artikel · артикль')};
const genders:Record<string,string>={MASC:tr('мужской'),FEM:tr('женский'),NEUT:tr('средний')};
const labels:Record<string,string>={NOM:'Nominativ',GEN:'Genitiv',DAT:'Dativ',ACC:'Akkusativ',SG:tr('единственное число'),PL:tr('множественное число'),MASC:tr('мужской род'),FEM:tr('женский род'),NEUT:tr('средний род'),IND:'Indikativ',SBJV:'Konjunktiv',IMP:'Imperativ',PRS:'Präsens',PST:'Präteritum',PTCP:'Partizip',NFIN:'Infinitiv',CMPR:'Komparativ',SPRL:'Superlativ','1':tr('1-е лицо'),'2':tr('2-е лицо'),'3':tr('3-е лицо'),LGSPEC01:tr('форма с zu')};
const sources:Record<string,string>={U:'UniMorph',M:'MucLex',W:tr('Wiktionary · проверенные формы'),G:tr('Grammis · грамматические таблицы')};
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
  const matches=new Set([...a.matches.map(([f])=>f),...(a.compoundMatches||[]).map(m=>m.form)]);
  const subtitle=[POS[a.pos],a.gender.split('+').map(g=>genders[g]).filter(Boolean).join(' / '),a.grammaticalLabel,sources[a.source]||a.source].filter(Boolean).join(' · ');
  card.innerHTML='<header class="fr-entry-header"><div><h3 lang="de">'+(article?'<small>'+esc(article)+' </small>':'')+esc(a.lemma)+'</h3><p>'+esc(subtitle)+'</p></div><button type="button" class="fr-action">'+tr('В словарях')+'</button></header>'+
    (a.approximate?'<p class="fr-approx">'+tr('Совпадение без учёта регистра')+'</p>':'')+
    '<div class="fr-morph" data-profile-section="morphology"><p class="fr-query-label">'+tr('Форма ')+'<span lang="de">'+esc(word)+'</span></p><ul class="fr-readings">'+
    (a.matches.length||a.compoundMatches?.length?[...a.matches.map(([f,tags])=>'<li class="fr-reading"><strong>'+esc(describe(tags))+'</strong><span class="fr-example" lang="de">'+esc(f)+'</span></li>'),...(a.compoundMatches||[]).map(m=>'<li class="fr-reading"><strong>'+esc(m.title+' · '+m.person+(m.aux?' · '+m.aux:''))+'</strong><span class="fr-example" lang="de">'+esc(m.form)+'</span></li>')].join(''):'<li class="fr-reading"><strong>'+tr('Начальная форма')+'</strong></li>')+'</ul></div>';
  card.querySelector('button')!.onclick=open;
  const paradigm=document.createElement('div');paradigm.dataset.profileSection=a.pos==='V'?'conjugation':'declension';paradigm.className='de-paradigms';
  if(a.pos==='PRON'||a.pos==='DET'){
    const rows=a.pos==='PRON'?cases.map(c=>[labels[c],cell(get(a.forms,c),matches)]):cases.map(c=>[labels[c],...['MASC','FEM','NEUT','PL'].map(g=>cell(get(a.forms,c,g),matches))]);
    const title=a.pos==='PRON'?'Personalpronomen / Reflexivpronomen':'Artikelflexion';
    paradigm.append(block(title,table(a.pos==='PRON'?['Kasus',tr('Форма')]:['Kasus','Maskulin','Feminin','Neutrum','Plural'],rows,title)));
    const note=document.createElement('p');note.className='fr-note';note.textContent=a.pos==='PRON'?tr('Личные местоимения: Genitiv употребляется редко.'):tr('Артикль ein не имеет множественного числа. Притяжательные артикли не равнозначны самостоятельным местоимениям.');
    const link=document.createElement('a');link.href=a.pos==='PRON'?pronounSource:articleSource;link.target='_blank';link.rel='noopener';link.textContent=' · Grammis (IDS)';note.append(link);paradigm.append(note);
  } else if(a.pos==='N'){
    const rows=cases.map((c,i)=>[labels[c],cell(get(a.forms,c,'SG'),matches,articleMap[a.gender]?.[i]),cell(get(a.forms,c,'PL'),matches,articleMap.PL[i])]);
    paradigm.append(block('Deklination',table(['Kasus','Singular','Plural'],rows,'Deklination')));
  } else if(a.pos==='ADJ'){
    const rows=cases.map(c=>[labels[c],...['MASC','FEM','NEUT','PL'].map(g=>cell(get(a.forms,c,g),matches))]);
    paradigm.append(block(tr('Deklination · формы источника'),table(['Kasus','Maskulin','Feminin','Neutrum','Plural'],rows,'Adjektivdeklination')));
    paradigm.append(block('Komparation',table([tr('Степень'),tr('Форма')],[['Positiv',cell([a.lemma],matches)],['Komparativ',cell(get(a.forms,'CMPR'),matches)],['Superlativ',cell(get(a.forms,'SPRL'),matches)]],'Komparation')));
    const derived=adjectiveTables(a);
    for(const mode of derived){
      const rows=cases.map((c,i)=>[labels[c],...mode.forms[i].map(fs=>cell(fs,matches))]);
      paradigm.append(block(mode.title,table(['Kasus','Maskulin','Feminin','Neutrum','Plural'],rows,mode.title)));
    }
    const note=document.createElement('p');note.className='fr-note';
    note.textContent=derived.length?tr('Три типа склонения рассчитаны по грамматическим правилам; основа проверена по всем 16 сильным формам UniMorph. Во множественном числе смешанный тип — после kein / притяжательного артикля.'):tr('Не удалось подтвердить основу по всем сильным формам. Показываются только формы источника.');
    const ref=document.createElement('a');ref.href=adjectiveSource;ref.target='_blank';ref.rel='noopener';ref.textContent=' · Grammis (IDS)';note.append(ref);paradigm.append(note);
  } else {
    for(const [mood,tense,title] of [['IND','PRS','Indikativ · Präsens'],['IND','PST','Indikativ · Präteritum'],['SBJV','PRS','Konjunktiv I'],['SBJV','PST','Konjunktiv II']]){
      const rows=subjects.map((s,i)=>[s,cell(get(a.forms,mood,tense,i<3?'SG':'PL',String(i%3+1)),matches)]);
      if(a.forms.some(([,ts])=>ts.includes(mood)&&ts.includes(tense)))paradigm.append(block(title,table([tr('Лицо'),tr('Форма')],rows,title)));
    }
    const imp=a.forms.filter(([,ts])=>ts.includes('IMP'));
    if(imp.length)paradigm.append(block('Imperativ',table([tr('Лицо'),tr('Форма')],[['du',cell(get(imp,'SG'),matches)],['ihr',cell(get(imp,'PL'),matches)]],'Imperativ')));
    const nonfinite=[['Infinitiv',cell(get(a.forms,'NFIN').filter(f=>!get(a.forms,'LGSPEC01').includes(f)),matches)],['Infinitiv mit zu',cell(get(a.forms,'NFIN','LGSPEC01'),matches)],['Partizip I',cell(get(a.forms,'PTCP','PRS'),matches)],['Partizip II',cell(get(a.forms,'PTCP','PST'),matches)]];
    paradigm.append(block('Infinitiv und Partizipien',table([tr('Форма'),''],nonfinite,'Infinitiv und Partizipien')));
    const generated=compounds(a);
    if(generated.length){
      const heading=document.createElement('h4');heading.className='de-compound-heading';heading.textContent=tr('Составные формы');paradigm.append(heading);
      for(const item of generated){
        const title=item.title+(item.choice?' · '+item.choice.aux:'');
        const rows=subjects.map((s,i)=>[s,cell(item.forms[i],matches)]);
        const card=block(title,table([tr('Лицо'),tr('Форма')],rows,title));
        if(item.passive){const note=document.createElement('p');note.className='fr-note de-evidence';note.textContent=tr('Расчёт werden-пассива по корпусно засвидетельствованному причастию; не все значения допускают пассив с подлежащим.');card.append(note);}
        if(item.choice){
          const note=document.createElement('p');note.className='fr-note de-evidence';
          note.textContent=item.choice.label+' · ';
          const link=document.createElement('a');link.href=item.choice.source;link.target='_blank';link.rel='noopener';link.textContent=tr('Источник');note.append(link);card.append(note);
        }
        paradigm.append(card);
      }
      const note=document.createElement('p');note.className='fr-note';
      note.textContent=generated.some(x=>x.choice)?tr('Расчёт для указанного употребления и без зависимого инфинитива. Выбор вспомогательного глагола может зависеть от смысла.'):tr('Futur I рассчитан по инфинитиву. Для Perfekt нет достаточно надёжных сведений о вспомогательном глаголе.');
      paradigm.append(note);
    }
    if(a.forms.some(([f,t])=>t.includes('IND')&&f.includes(' '))){
      const note=document.createElement('p');note.className='fr-note';note.textContent=tr('Раздельные формы сохранены из источника. Разбор фразы с произвольным порядком слов пока не поддерживается.');paradigm.append(note);
    }
  }
  card.append(paradigm);
  if(a.pos==='V'){
    const gov=document.createElement('div');gov.dataset.profileSection='government';gov.className='de-government';
    const curated=practicalGovernment(a.lemma);
    const add=(title:string,html:string)=>{const section=block(title,html);gov.append(section);return section;};
    if(curated.length){
      const html=curated.map(([example,note])=>'<div class="de-gov-pattern"><strong lang="de">'+esc(example)+'</strong><p>'+esc(note)+'</p></div>').join('');
      const section=add(tr('Основные конструкции · справочные схемы'),html);
      const note=document.createElement('p');note.className='fr-note de-evidence';note.textContent=tr('Схемы не исчерпывают значения глагола. ');
      const link=document.createElement('a');link.href='https://de.wiktionary.org/wiki/'+encodeURIComponent(a.lemma);link.target='_blank';link.rel='noopener';link.textContent=tr('Статья Wiktionary');note.append(link);section.append(note);
    }
    const rows=a.government||[];
    const frequent=rows.filter(r=>r[3]>=2);
    const renderRows=(items:typeof rows)=>items.map(([prep,casus,kind,count])=>{
      const c={Acc:'Akkusativ',Dat:'Dativ',Gen:'Genitiv'}[casus]||'';
      const form=kind==='clause'?(prep==='zu'?'zu + Infinitiv':prep+tr(' + придаточное')):[prep,c].filter(Boolean).join(' + ');
      const desc=kind==='argument'?tr('размечено как аргумент'):kind==='oblique'?tr('предложная группа · может быть обстоятельством'):tr('зависимая клауза');
      return '<div class="de-gov-pattern"><strong lang="de">'+esc(form)+'</strong><p>'+esc(desc)+' · '+count+tr(' наблюд.')+'</p></div>';
    }).join('');
    if(frequent.length)add(tr('Корпусные наблюдения · UD German GSD'),renderRows(frequent));
    const singles=rows.filter(r=>r[3]===1);
    if(singles.length){const el=add(tr('Единичные наблюдения'),renderRows(singles));el.open=false;}
    const note=document.createElement('p');note.className='fr-note';
    note.textContent=rows.length?tr('Корпусные частоты не доказывают обязательность дополнения, управление или нормативность: возможны обстоятельства и ошибки автоматической разметки.'):tr('В данном корпусе нет подходящих размеченных конструкций для этого глагола.');
    const source=document.createElement('a');source.href=governmentSource;source.target='_blank';source.rel='noopener';source.textContent=' · UD German GSD';note.append(source);gov.append(note);
    card.append(gov);
  }
  return card;
}
