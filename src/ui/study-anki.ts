import {localDay,readingLocation,type Flashcard} from '../core/flashcards';
import {grammarNote} from '../core/recall';
import {contextOf} from '../core/reading-pair';
import {uiEnglish} from './locale';
import {button,el} from './study-elements';
import {say} from './study-shelf';
import './study-anki.css';

// Only generated line breaks are markup. Also escape Anki [sound:...],
// [latex], MathJax, template delimiters and spreadsheet formula prefixes.
function field(text:string){
 return text.normalize('NFC').trim().replace(/\r\n?|\u2028|\u2029/g,'\n')
  .replace(/[\t"&'<>\[\]{}\\]|^[=+@-]/gu,c=>'&#'+c.charCodeAt(0)+';').replaceAll('\n','<br>');
}
function row(c:Flashcard){
 const pair=readingLocation(c.sourceId)?.pair;
 const grammar=grammarNote(c,uiEnglish());
 const extras=pair?[pair.firstContext,contextOf(pair.other),pair.gloss]:[grammar];
 const back=[c.back,...extras.filter(text=>text&&!c.back.includes(text))].join('\n\n');
 // Every user set is one child of Platinum. Disallow additional hierarchy
 // markers in user titles and keep one TSV line per card, even for excerpts.
 const title=c.deck.normalize('NFC').trim().replace(/[\r\n\t]/gu,' ').replaceAll(':','∶')
  .replaceAll('<','‹').replaceAll('>','›').replace(/["\[\]{}\\]/gu,'·');
 return {guid:'pd'+c.id.replaceAll('-',''),deck:'Platinum::'+title,front:field(c.front),back:field(back)};
}

function downloadText(cards:Flashcard[]){
 const headers=['#separator:tab','#html:true','#guid column:1','#deck column:2','#tags:Platinum','#columns:GUID\tDeck\tFront\tBack'];
 const lines=cards.map(card=>{
  const {guid,deck,front,back}=row(card);
  return [guid,deck,front,back].join('\t');
 });
 const url=URL.createObjectURL(new Blob([headers.join('\n')+'\n',lines.join('\n')+'\n'],{type:'text/tab-separated-values;charset=utf-8'}));
 try{
  const link=document.createElement('a');
  link.href=url;link.download='Platinum-'+localDay()+'.tsv';link.click();
 }finally{setTimeout(()=>URL.revokeObjectURL(url),30_000);}
}

export function ankiExport(cards:Flashcard[]){
 const panel=el('section','','pd-anki'),status=el('p','','pd-anki-status');
 const trigger=button(say('В Anki','Export to Anki'),()=>{
  panel.hidden=!panel.hidden;
  trigger.setAttribute('aria-expanded',String(!panel.hidden));
 },'pd-anki-toggle');
 panel.hidden=true;panel.id='pd-anki-export';
 trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',panel.id);
 const count=el('strong',say('В выбранном списке · ','Matching cards · ')+cards.length);
 const tip=el('p',say('Сохранятся наборы, слова, ответы и примеры. История повторений останется в Platinum.',
  'Sets, words, answers and examples are included. Review history stays in Platinum.'));
 const actions=el('div','','pd-anki-actions');
 const api=window.platinumDesktop;
 const failed=()=>{status.textContent=say('Не удалось создать файл. Попробуй ещё раз.','Could not create the file. Try again.');};
 const tsv=button(say('Таблица TSV','TSV file'),()=>{
  try{
   downloadText(cards);
   status.textContent=say('Импортируй TSV в Anki как обычные карточки с двумя полями. Разделитель — табуляция. Оставь HTML включённым.',
    'Import the TSV into Anki as Basic notes with two fields. Use tabs and keep HTML enabled.');
  }catch{failed();}
 },'pd-anki-tsv');
 if(api?.saveAnki){
  const save=button(say('Сохранить .apkg','Save .apkg'),async()=>{
   save.disabled=tsv.disabled=true;
   status.textContent=say('Готовим набор…','Preparing cards…');
   try{
    const ok=await api.saveAnki(cards.map(row));
    status.textContent=ok?say('Готово. Открой файл в Anki. Наборы будут в колоде Platinum.',
     'Open the file in Anki. Your sets appear under Platinum.'):say('Файл не сохранён.','File not saved.');
   }catch{failed();}
   finally{save.disabled=tsv.disabled=false;}
  },'pd-anki-save pd-card-primary');
  actions.append(save);
 }
 actions.append(tsv);status.setAttribute('role','status');
 panel.append(count,tip,actions,status);
 return {trigger,panel};
}
