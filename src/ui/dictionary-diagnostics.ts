import {diagnosticCsv,findingLabels,type DiagnosticReport,type Finding} from '../core/dictionary-diagnostics';
import {tr} from './locale';

export type InspectSource=(id:string,limit:number,signal:AbortSignal,
  progress:(phase:'index'|'articles',done:number,total:number)=>void)=>Promise<DiagnosticReport>;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const ui=(text:string)=>Object.assign(el('span',text),{className:'pd-ui-label'});
function message(...parts:(string|HTMLElement)[]){
  const p=el('p');p.append(...parts);return p;
}
function button(label:string,action:()=>void){
  return Object.assign(el('button',label),{type:'button',className:'chip',onclick:action});
}
function download(r:DiagnosticReport,format:'csv'|'json'){
  const blob=new Blob([format==='csv'?diagnosticCsv(r):JSON.stringify(r,null,2)],{type:format==='csv'?'text/csv;charset=utf-8':'application/json'});
  const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='dictionary-diagnostics.'+format;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function diagnosticPanel(rows:{id:string;name:string}[],inspect:InspectSource,back:()=>void){
  const section=el('section');section.className='library-diagnostics';
  const heading=el('h3',tr('Проверка словаря'));heading.tabIndex=-1;
  const source=el('select'),limit=el('select');limit.className='pd-ui-label';
  for(const row of rows)source.add(new Option(row.name+' · '+row.id,row.id));
  for(const [n,label] of [[0,'Только индекс'],[16,'До 16 записей'],[64,'До 64 записей']] as const)limit.add(new Option(tr(label),String(n)));
  const controls=el('div');controls.className='library-controls';
  for(const [label,node] of [[tr('Словарь'),source],[tr('Выборка статей'),limit]] as const){
    const l=el('label');l.append(ui(label),' ',node);controls.append(l);
  }
  const status=el('p');status.setAttribute('role','status');
  const results=el('div');
  let job:AbortController|undefined;
  const stop=button(tr('Остановить'),()=>{job?.abort();stop.disabled=true;});
  const run=button(tr('Проверить'),()=>void start());
  run.disabled=!rows.length;stop.disabled=true;
  const reset=()=>{results.replaceChildren();status.textContent='';};
  source.onchange=limit.onchange=reset;
  async function start(){
    reset();const current=new AbortController();job=current;
    run.disabled=source.disabled=limit.disabled=true;stop.disabled=false;
    const progress=(phase:'index'|'articles',done:number,total:number)=>{
      if(job!==current)return;
      status.replaceChildren(ui(tr(phase==='index'?'Общий индекс':'Выборка статей')),' · '+done+' / '+total);
    };
    status.replaceChildren(ui(tr('Проверяю индекс…')));
    try{
      const r=await inspect(source.value,Number(limit.value),current.signal,progress);
      if(job!==current)return;
      status.replaceChildren(ui(tr(r.cancelled?'Проверка остановлена':'Проверка завершена')));
      results.append(el('p',r.sourceId+' · '+r.format.toUpperCase()));
      if(r.records!==null){
        const counts=[
          [tr('Записей в источнике'),r.records],[tr('Просмотрено видимых заголовков'),r.visible],[tr('Скрытые служебные записи'),r.hidden],
          [tr('Попыток чтения статей'),r.attempted],[tr('Пропущено скрытых в выборке'),r.skippedHidden],
          [tr('Записей без попытки чтения'),r.records-r.attempted]];
        results.append(message(...counts.flatMap(([label,value],i)=>[i?' · ':'',ui(String(label)),' '+value])));
      }
      if(r.resources==='dsl-loose-presence')results.append(message(ui(tr('Локальные ресурсы DSL')+' · '+tr('Проверено')),' '+r.resourceChecks+' · ',ui(tr('Пропущено')),' '+r.skippedResourceRefs));
      if(!r.indexComplete)results.append(message(ui(tr('Проверка заголовков не завершена.'))));
      const list=el('ul');
      for(const [code,item] of Object.entries(r.findings)){
        const ids=item.entries.join(', ');
        const li=el('li');li.append(ui(tr(({fault:'Ошибка',compatibility:'Совместимость',observation:'Наблюдение',heuristic:'Признак'} as const)[item.kind])+' · '+tr(findingLabels[code as Finding])),' ('+item.count+')');
        if(ids)li.append(' · ',ui(tr('Номера записей')),' '+ids);
        list.append(li);
      }
      results.append(list.children.length?list:message(ui(tr('В проверенной части замечаний нет.'))));
      results.append(button(tr('Скачать JSON'),()=>download(r,'json')),button(tr('Скачать CSV'),()=>download(r,'csv')));
    }catch{if(job===current)status.replaceChildren(ui(tr('Проверка недоступна. Откройте библиотеку после загрузки.')));}
    finally{if(job===current){job=undefined;run.disabled=source.disabled=limit.disabled=false;stop.disabled=true;}}
  }
  controls.append(run,stop);
  section.append(button(tr('← Библиотека'),back),heading,el('p',tr('Записи для чтения выбираются через равные интервалы. Проверяются символ замены и цель прямой ссылки @@@LINK. В DSL без ZIP проверяется наличие до восьми локальных изображений или звуков на запись. Содержимое вложений и цепочки ссылок не проверяются.')),controls,status,results);
  return {section,focus:()=>heading.focus(),dispose(){job?.abort();job=undefined;}};
}
