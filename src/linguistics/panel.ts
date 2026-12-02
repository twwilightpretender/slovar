import { analyse, verbTags } from "./client";
import { install, installed, type Analysis } from './fr';
import { esc } from '../ui/render';

const labels: Record<string,string> = {indicative:'Indicatif', conditional:'Conditionnel', imperative:'Impératif', subjunctive:'Subjonctif', participle:'Participe', infinitive:'Infinitif', present:'présent', imperfect:'imparfait', future:'futur simple', simplePast:'passé simple', past:'passé', masculine:'masculin', feminine:'féminin', singular:'singulier', plural:'pluriel', firstPerson:'1ʳᵉ pers.', secondPerson:'2ᵉ pers.', thirdPerson:'3ᵉ pers.'};
function describe(values: string[]) { return values.filter(s=>s && s!=='-').map(s=>labels[s] || s).join(' · '); }
function person(f: string[]) {
  return ['firstPerson','secondPerson','thirdPerson'].indexOf(f[6]) + (f[2]==='plural'?3:0);
}
const subjects = ['je','tu','il / elle','nous','vous','ils / elles'];
interface Row { label:string; word:string; selected:boolean; order:number }
function table(groups: Map<string,Row[]>) {
  return [...groups].sort((a,b)=>Number(b[1].some(r=>r.selected))-Number(a[1].some(r=>r.selected))).map(([title,rows])=>'<section><h4>'+esc(title)+'</h4><table>'+rows.sort((a,b)=>a.order-b.order).map(r=>'<tr'+(r.selected?' class="fr-match"':'')+'><td>'+esc(r.label)+'</td><td>'+esc(r.word)+'</td></tr>').join('')+'</table></section>').join('');
}
function add(groups:Map<string,Row[]>,title:string,row:Row) {
  if(!groups.has(title)) groups.set(title,[]);
  groups.get(title)!.push(row);
}
function withClitic(word:string, personIndex:number) {
  const clitic=['me','te','se','nous','vous','se'][personIndex] || 'se';
  return clitic.endsWith('e') && /^[aeéêèâîiouœ]/i.test(word) ? clitic.slice(0,-1)+'’'+word : clitic+' '+word;
}
function simple(a:Analysis, analytical:boolean, reflexive:boolean) {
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
  return table(groups);
}
const compoundNames:Record<string,string>={'indicative:present':'Indicatif · passé composé','indicative:imperfect':'Indicatif · plus-que-parfait','indicative:simplePast':'Indicatif · passé antérieur','indicative:future':'Indicatif · futur antérieur','subjunctive:present':'Subjonctif · passé','subjunctive:imperfect':'Subjonctif · plus-que-parfait','conditional:present':'Conditionnel · passé','imperative:present':'Impératif · passé','infinitive:-':'Infinitif passé','participle:present':'Participe composé'};
interface Frame {title:string; auxiliary:string; agreement:'subject'|'none'; reflexive?:boolean}
function frames(lemma:string,tags:string[]):Frame[] {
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
async function compose(a:Analysis,frame:Frame) {
  const aux=(await analyse(frame.auxiliary)).find(x=>x.entry[0][2]==='Verbe');
  if(!aux) throw Error('Нет парадигмы вспомогательного глагола');
  const groups=new Map<string,Row[]>(), forms=a.entry[1];
  for(const f of aux.entry[1]){
    const title=compoundNames[f[3]+':'+f[5]];
    if(!title) continue;
    const idx=person(f);
    if(idx>=0 && (!forms.some(x=>x[3]===f[3] && person(x)===idx) || (a.entry[0][3]==='impersonnel' && idx!==2))) continue;
    const parts=forms.filter(x=>x[3]==='participle' && x[5]==='past' && (frame.agreement==='none'?x[2]==='singular' && x[4]==='masculine':idx<0 || x[2]===f[2]));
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
  return table(groups);
}
export function attachFrench(dialog:HTMLDialogElement,openLemma:(s:string)=>void) {
  const input=dialog.querySelector('input')!, result=dialog.querySelector<HTMLElement>('.fr-result')!;
  let sequence=0;
  async function search(){
    const id=++sequence, word=input.value.trim();
    if(!word) {result.replaceChildren();return;}
    try {
      if(!await installed()){
        if(id!==sequence)return;
        result.innerHTML='<button class="btn">Подключить французский пакет · 19,6 МБ</button>';
        const button=result.querySelector('button')!;
        button.onclick=async()=>{button.disabled=true;try{await install((n,total)=>button.textContent='Загрузка '+Math.round(n/total*100)+' %');await search();}catch(e){button.disabled=false;button.textContent='Повторить загрузку · '+String(e)}};
        return;
      }
      if(id!==sequence)return;
      result.textContent='Разбор…';
      const analyses=await analyse(word);
      if(id!==sequence)return;
      result.replaceChildren();
      if(!analyses.length)result.textContent='В Morphalou нет разбора для этой формы.';
      for(const a of analyses){
        const lemma=a.entry[0], verb=lemma[2]==='Verbe';
        const card=document.createElement('section');
        const readings=[...new Set(a.matches.map(f=>describe([f[3],f[5],f[6],f[4]==='-'?lemma[5]:f[4],f[2]])))];
        card.innerHTML='<h3>'+esc(lemma[0]==='avérer' && /^s['’]/i.test(word)?'s’avérer':lemma[0])+'</h3><p>'+esc([lemma[2],lemma[3],a.approximate?'приблизительное совпадение':'',a.prefix?'разбор выделенной части формы':''].filter(Boolean).join(' · '))+'</p>'+readings.map(s=>'<div>'+esc(s)+'</div>').join('')+'<button class="chip">В словарях</button>';
        card.querySelector('button')!.onclick=()=>{dialog.close();openLemma(lemma[0]);};
        if(verb){
          let tags=await verbTags(lemma[0]);
          if(id!==sequence)return;
          if(lemma[0]==='sortir'){
            const hasRegular=a.entry[1].some(f=>f[0]==='sortissent');
            const hasIrregular=a.entry[1].some(f=>f[0]==='sortent');
            if(hasRegular!==hasIrregular)tags=tags.filter(t=>t.startsWith(hasRegular?'v2':'v3'));
          }
          const constructions=frames(lemma[0],tags);
          const details=document.createElement('details');
          details.innerHTML='<summary>Спряжение</summary><div class="fr-grid"></div>';
          const grid=details.querySelector<HTMLElement>('.fr-grid')!;
          const reflexive = /^s['’]|^se /i.test(word) && tags.some(t=>['p','q','e'].includes(t[6])) || tags.some(t=>t[6]==='p');
          grid.innerHTML=simple(a,false,reflexive);
          if(lemma[0]==='venir'){
            const toggle=document.createElement('button');toggle.className='chip';toggle.textContent='Основы и окончания · présent';let on=false;
            toggle.onclick=()=>{on=!on;grid.innerHTML=simple(a,on,reflexive);toggle.setAttribute('aria-pressed',String(on))};details.insertBefore(toggle,grid);
          }
          for(const frame of constructions){
            const extra=document.createElement('details');extra.innerHTML='<summary>Составные формы · '+esc(frame.title)+'</summary><div class="fr-grid"></div>';
            extra.ontoggle=async()=>{if(extra.open)try{extra.lastElementChild!.innerHTML=await compose(a,frame)}catch(e){extra.lastElementChild!.textContent=String(e)}};
            details.append(extra);
          }
          if(!constructions.length){
            const manual=document.createElement('details');
            manual.innerHTML='<summary>Составные формы по заданной конструкции</summary><p>Источник не уточняет конструкцию. Выберите условия своего примера.</p><label>Конструкция <select><option value="">Выбрать…</option><option value="avoir">avoir, без предшествующего прямого дополнения</option><option value="être">être, согласование с подлежащим</option></select></label><div class="fr-grid"></div>';
            const select=manual.querySelector('select')!;
            select.onchange=async()=>{
              const auxiliary=select.value;
              manual.lastElementChild!.replaceChildren();
              if(!auxiliary)return;
              try{
                const html=await compose(a,{auxiliary,title:'',agreement:auxiliary==='être'?'subject':'none'});
                if(select.value===auxiliary)manual.lastElementChild!.innerHTML=html;
              }catch(e){manual.lastElementChild!.textContent=String(e)}
            };
            details.append(manual);
          }
          card.append(details);
        }
        result.append(card);
      }
    } catch(e){if(id===sequence) result.textContent='Не удалось открыть французский пакет. '+String(e)}
  }
  dialog.querySelector('form')!.onsubmit=e=>{e.preventDefault();void search()};
  dialog.querySelector<HTMLButtonElement>('.fr-close')!.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>sequence++);
  return (word:string)=>{input.value=word;dialog.showModal();input.focus();void search()};
}
