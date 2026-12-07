import {languages,types} from './library-meta';
import {propose,academicCompare,createLanguageGroups,selectedCatalog,canUndoSmart,smartAcademicActive,type CatalogRow,type Proposal} from './smart-librarian';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void)=>Object.assign(el('button',text),{type:'button',className:'chip',onclick:fn});
export function librarianPanel(rows:()=>CatalogRow[],actions:{apply:(p:Proposal[],selected:Set<string>,groups:boolean,academic:boolean)=>boolean;undo:()=>boolean;duplicates:()=>string[][];changed:()=>void}){
 const section=el('section');section.className='library-smart';section.hidden=true;
 function render(message?:string){
  section.replaceChildren();
  const data=rows(),proposals=data.map(propose).sort((a,b)=>academicCompare({name:a.suggestion,meta:a.proposedMeta},{name:b.suggestion,meta:b.proposedMeta}));
  // Do not automatically choose two identical normalized titles.
  const counts=new Map<string,number>();for(const p of proposals){const k=p.suggestion.toLocaleLowerCase();counts.set(k,(counts.get(k)||0)+1);}
  for(const p of proposals)if((counts.get(p.suggestion.toLocaleLowerCase())||0)>1&&!p.protectedName){p.review=true;p.reason+=' · совпадающее название';}
  const selected=new Set(proposals.filter(p=>!p.protectedName&&!p.review&&p.suggestion!==p.name).map(p=>p.id));
  const controls=el('div');controls.className='library-controls';
  const check=(text:string,checked:boolean)=>{const box=el('input');box.type='checkbox';box.checked=checked;const lab=el('label',text);lab.prepend(box);controls.append(lab);return box;};
  const groups=check('Создать / обновить языковые подборки',true),academic=check('Академический порядок',true);
  const title=el('h3','Умный библиотекарь');
  const note=el('p','Локальный анализ названий, путей и метаданных. Ручные названия, языки, группы и порядок хранятся отдельно. Перетаскивание словаря выключает академический режим. Файлы не изменяются. Академический режим сортирует автоматические группы; ручные группы и настройка частоты имеют приоритет.');
  const info=el('p');info.setAttribute('role','status');
  const groupPreview=el('details'),groupSummary=el('summary');groupPreview.append(groupSummary);
  const count=()=>{const groups=createLanguageGroups(selectedCatalog(proposals,selected));info.textContent=proposals.length+' источников · '+selected.size+' новых названий выбрано · '+proposals.filter(p=>p.review).length+' требуют проверки · '+groups.length+' языковых подборок';groupSummary.textContent='Предлагаемые языковые подборки';groupPreview.replaceChildren(groupSummary);for(const g of groups)groupPreview.append(el('p',g.name+' · '+g.members.length));};
  const preview=el('div');preview.className='library-smart-preview';
  for(const p of proposals){
   const item=el('div');item.className='library-smart-row';
   const choice=el('input');choice.type='checkbox';choice.checked=selected.has(p.id);choice.disabled=p.protectedName||p.suggestion===p.name;
   choice.setAttribute('aria-label','Применить название: '+p.suggestion);
   const details=el('div'), classification=el('small');
   const classify=()=>{const m=choice.checked?p.proposedMeta:p.meta;classification.textContent=(languages[m.from]||m.from)+(m.bidirectional?' ↔ ':' → ')+(languages[m.to]||m.to)+' · '+(types[m.type]||m.type)+(p.manual?' · вручную':' · автоматически');};
   choice.onchange=()=>{if(choice.checked)selected.add(p.id);else selected.delete(p.id);classify();count();};
   classify();details.append(el('strong',p.suggestion),el('small',(p.suggestion!==p.name?p.name+' → ':'')+p.reason+(p.review?' · Проверьте':'')),classification);
   item.append(choice,details);preview.append(item);
  }
  const duplicates=actions.duplicates(),dup=el('details');dup.append(el('summary','Возможные дубликаты: '+duplicates.length+' групп'));
  dup.append(el('p','Совпадение названий или количества заголовков — только сигнал, не доказательство. Ничего не удаляется и не скрывается.'));
  const byId=new Map(proposals.map(p=>[p.id,p]));
  for(const g of duplicates)dup.append(el('p',g.map(id=>byId.get(id)?.name||id).join(' · ')));
  const bar=el('div');bar.className='library-controls';
  const apply=button('Применить выбранное',()=>{
   // A stale preview must never overwrite a new manual setting or library.
   const now=rows();if(JSON.stringify(now)!==JSON.stringify(data)){info.textContent='Библиотека изменилась. Пересчитайте предложения.';return;}
   if(!actions.apply(proposals,selected,groups.checked,academic.checked)){info.textContent='Не удалось сохранить каталог. Изменения не применены.';return;}
   actions.changed();render('Каталог применён. Ручные настройки сохранены.');
  });apply.classList.add('btn');apply.disabled=!data.length||data.some(r=>r.status==='queued'||r.status==='indexing');
  const undo=button('Отменить последнее применение',()=>{if(actions.undo()){actions.changed();render('Последнее применение отменено.');}else info.textContent='Не удалось отменить изменение.';});undo.disabled=!canUndoSmart();
  const exp=button('Экспорт названий',()=>{const names=Object.fromEntries(proposals.map(p=>[p.id,selected.has(p.id)?p.suggestion:p.name]));const blob=new Blob([JSON.stringify({version:1,names},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='Slovar names.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  bar.append(apply,undo,exp,button('Пересчитать',()=>render()),button('Закрыть',()=>section.hidden=true));
  if(!data.length)note.textContent='Сначала подключите папку со словарями.';
  if(smartAcademicActive())note.textContent+=' Академический режим активен.';
  count();if(message)info.textContent=message;section.append(title,note,controls,info,bar,dup,groupPreview,preview);
 }
 return {section,open(){section.hidden=false;render();},invalidate(){section.hidden=true;}};
}
