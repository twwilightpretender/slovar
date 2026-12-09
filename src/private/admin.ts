import {tr} from '../ui/locale';
import {privateRequest} from './request';
import {loadLayout,guessLang} from '../ui/layout';
import {collections} from '../ui/library-collections';
import './admin.css';
type Source={sourceId:number;id:string;source:string;filename:string;count:number};
type Rights=number[]|'all';
type Snapshot={version:number;accounts:{user:string;sources:Rights}[];sources:Source[]};
type ServerStatus={release:string;observedAt:string;api:'running';uptimeSeconds:number;memoryBytes:number;hostMemory:{totalBytes:number;freeBytes:number};accounts:number;guestsWithAccess:number;dictionaries:number;entries:number;policyVersion:number;backup:{state:'verified'|'stale'|'unknown';createdAt:string|null;verifiedAt:string|null}};
type Audit={version:number;actor:string;target:string;changed_at:string;old_rights:Rights;new_rights:Rights};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;};
const button=(text:string,action:()=>void)=>{const b=el('button',text);b.type='button';b.className='chip';b.onclick=action;return b;};
async function request<T>(path:string,body?:unknown):Promise<T>{
 const r=await privateRequest('/api/admin/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{headers:{'Content-Type':'application/json','X-Slovar-Admin':'1'},body:JSON.stringify(body)})});
 if(!r.ok)throw Error(r.status===409?tr('Права уже изменены в другой сессии. Обнови данные перед сохранением.'):'HTTP '+r.status);
 return r.json() as Promise<T>;
}
export function attachAdmin(){
 if(document.getElementById('private-admin-open'))return;
 const anchor=document.getElementById('settingsbtn');
 if(!anchor)return;
 const open=button(tr('Права доступа'),()=>void show());open.id='private-admin-open';anchor.after(open);
 async function show(){
  open.disabled=true;
  const dialog=el('dialog');dialog.id='private-admin';dialog.setAttribute('aria-labelledby','private-admin-title');
  const h=el('h2',tr('Управление доступом'));h.id='private-admin-title';
  const head=el('div');head.className='admin-row';
  const status=el('p',tr('Загружаю права…'));status.setAttribute('role','status');
  const content=el('div'),auditContent=el('div'),healthContent=el('section');healthContent.id='private-admin-health';
  let dirty=false,busy=false;
  const close=()=>{if(!busy&&(!dirty||confirm(tr('Закрыть без сохранения изменений?'))))dialog.close();};
  head.append(h,button(tr('Закрыть'),close));dialog.append(head,healthContent,status,content,auditContent);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>{dialog.remove();open.disabled=false;});
  document.body.append(dialog);dialog.showModal();
  try{
   let snapshot=await request<Snapshot>('access');
   const healthHeader=el('div');healthHeader.className='admin-row';
   const healthBody=el('div');healthBody.setAttribute('role','status');
   const healthRefresh=button(tr('Обновить состояние'),()=>void showHealth());
   healthHeader.append(el('h3',tr('Состояние сервера')),healthRefresh);
   healthContent.append(healthHeader,healthBody);
   const date=(v:string|null)=>v?new Date(v).toLocaleString(document.documentElement.lang):tr('Нет данных');
   const mb=(v:number)=>Math.round(v/1048576).toLocaleString(document.documentElement.lang)+tr(' МиБ');
   let healthPending=false;
   async function showHealth(){
    if(healthRefresh.disabled){healthPending=true;return;}
    healthRefresh.disabled=true;healthBody.textContent=tr('Загружаю состояние…');
    try{
     const s=await request<ServerStatus>('status'),list=el('dl');list.className='admin-health-grid';
     const item=(name:string,value:string)=>{const cell=el('div');cell.append(el('dt',name),el('dd',value));list.append(cell);};
     item(tr('Версия API'),s.release);
     item('API',s.api==='running'?tr('Отвечает'):tr('Нет данных'));
     item(tr('Время работы'),Math.floor(s.uptimeSeconds/3600)+tr(' ч ')+Math.floor(s.uptimeSeconds%3600/60)+tr(' мин'));
     item(tr('Память API (RSS)'),mb(s.memoryBytes));
     item(tr('Свободная память ОС'),mb(s.hostMemory.freeBytes)+' / '+mb(s.hostMemory.totalBytes));
     item(tr('Аккаунты'),String(s.accounts));
     item(tr('Гости с доступом'),String(s.guestsWithAccess));
     item(tr('Словари'),s.dictionaries.toLocaleString(document.documentElement.lang));
     item(tr('Статьи каталога'),s.entries.toLocaleString(document.documentElement.lang));
     item(tr('Версия прав'),String(s.policyVersion));
     item(tr('Последняя копия'),date(s.backup.createdAt));
     item(tr('Проверка восстановления'),s.backup.state==='unknown'?tr('Нет подтверждения'):s.backup.state==='stale'?tr('Устарела (>36 ч)'):tr('Успешна'));
     item(tr('Проверено'),date(s.backup.verifiedAt));
     healthBody.replaceChildren(list,el('small',tr('Срез: ')+date(s.observedAt)+tr('. Проверка относится к последней копии; состояние таймера и доступность извне не измеряются.')));
    }catch{healthBody.textContent=tr('Состояние недоступно. Это не подтверждает сбой сервера или резервирования.');}
    finally{
     healthRefresh.disabled=false;
     if(healthPending&&dialog.isConnected){healthPending=false;void showHealth();}
    }
   }
   void showHealth();
   const analyticsSection=el('section');analyticsSection.id='private-admin-analytics';
   const analyticsHeader=el('div');analyticsHeader.className='admin-row';
   const analyticsBody=el('div');analyticsBody.setAttribute('role','status');
   const refreshAnalytics=button(tr('Обновить статистику'),()=>void showAnalytics());
   analyticsHeader.append(el('h3',tr('Использование Platinum Dict')),refreshAnalytics);
   analyticsSection.append(analyticsHeader,analyticsBody);healthContent.after(analyticsSection);
   async function showAnalytics(){
    if(refreshAnalytics.disabled)return;
    refreshAnalytics.disabled=true;analyticsBody.textContent=tr('Загружаю агрегированную статистику…');
    try{
     const data=await request<{state:'off'|'waiting'|'ready';from?:string;until?:string;partial?:boolean;archive?:'enabled'|'unavailable';rows?:{category:string;requestsAtLeast:number}[]}>('request-counters');
     if(data.state==='off'){analyticsBody.textContent=tr('Серверные счётчики отключены.');return;}
     if(data.state==='waiting'){analyticsBody.textContent=tr('Первая закрытая неделя ещё не готова. Следующая граница: ')+data.until+' (UTC).';return;}
     if(data.state!=='ready'||!Array.isArray(data.rows))throw Error('Invalid counters');
     const languages:Record<string,string>={fr:tr('Французский'),de:tr('Немецкий'),en:tr('Английский'),ru:tr('Русский'),la:tr('Латынь'),grc:tr('Греческий'),other:tr('Другие')};
     const sourceNames=new Map(snapshot.sources.map(s=>[String(s.sourceId),s.source]));
     const label=(category:string)=>category==='lookup'?tr('Запросы поиска'):category.startsWith('article/')?tr('Прямые запросы статей · ')+(sourceNames.get(category.slice(8))||tr('Источник ')+category.slice(8)):tr('Просмотр списка · ')+(languages[category.slice(7)]||tr('Другие'));
     analyticsBody.replaceChildren(el('p',tr('Неделя ')+data.from+' — '+data.until+tr(' (UTC, конечная дата не включается).')+(data.partial?tr(' Неполная неделя после запуска сервера.'):'')));
     const rows=el('section');rows.className='pd-admin-analytics-list';
     for(const row of [...data.rows].sort((a,b)=>b.requestsAtLeast-a.requestsAtLeast)){const line=el('p');line.append(el('span',label(row.category)),el('strong','≥ '+row.requestsAtLeast.toLocaleString(document.documentElement.lang)+tr(' запросов')));rows.append(line);}
     if(!data.rows.length)rows.append(el('p',tr('Нет публикуемых категорий.')));
     analyticsBody.append(rows,el('small',tr('Только запросы, не люди. Менее 20 запросов в категории скрыто; остальные округлены вниз до десятков. Текущая неделя не показывается. Текущая неделя хранится только в памяти. ')+(data.archive==='enabled'?tr('Последняя закрытая сводка сохраняется отдельно.'):data.archive==='unavailable'?tr('Архив закрытой сводки недоступен.'):tr('Закрытая сводка этой сборки также хранится только в памяти.'))));

    }catch{analyticsBody.textContent=tr('Статистика недоступна на этой версии сервера.');}
    finally{refreshAnalytics.disabled=false;}
   }
   // Explicit load avoids unnecessary requests from older Classic fixtures.
   if(document.documentElement.dataset.platinum==='1')void showAnalytics();else analyticsBody.textContent=tr('Нажми «Обновить статистику», чтобы загрузить сводку.');

   const user=el('select');user.setAttribute('aria-label',tr('Аккаунт'));
   const search=el('input');search.type='search';search.placeholder=tr('Название или путь словаря');search.setAttribute('aria-label',tr('Поиск словаря'));
   const group=el('select');group.setAttribute('aria-label',tr('Группа или коллекция'));
   const catalogue=el('div');catalogue.className='admin-sources';
   const count=el('p');count.setAttribute('aria-live','polite');
   const tools=el('div');tools.className='admin-row';
   const groups=new Map<string,Set<number>>();
   const layout=loadLayout(),mapped=new Map(snapshot.sources.map(s=>[s.id,s.sourceId]));
   const addGroup=(name:string,ids:number[])=>{if(ids.length)groups.set(name,new Set(ids));};
   for(const g of layout.groups)addGroup(tr('Группа: ')+g.name,snapshot.sources.filter(s=>layout.of[s.id]===g.id).map(s=>s.sourceId));
   for(const c of collections())addGroup(tr('Коллекция: ')+c.name,c.members.flatMap(id=>mapped.has(id)?[mapped.get(id)!]:[]));
   const langNames:Record<string,string>={fr:tr('Французский'),de:tr('Немецкий'),en:tr('Английский'),ru:tr('Русский'),la:tr('Латынь'),grc:tr('Греческий'),other:tr('Прочие')};
   for(const [lang,name] of Object.entries(langNames))addGroup(tr('Язык: ')+name,snapshot.sources.filter(s=>guessLang(s.id)===lang).map(s=>s.sourceId));
   group.append(new Option(tr('Группа / коллекция'),''));
   for(const name of groups.keys())group.append(new Option(name,name));
   let selected=new Set<number>(),active='';
   function baseline(){const rights=snapshot.accounts.find(a=>a.user===active)?.sources;return new Set(rights==='all'?snapshot.sources.map(s=>s.sourceId):rights||[]);}
   function updateCount(){
    const base=baseline();dirty=selected.size!==base.size||[...selected].some(id=>!base.has(id));
    count.textContent=tr('Выбрано ')+selected.size+tr(' из ')+snapshot.sources.length+(dirty?tr(' • есть несохранённые изменения'):'');
    save.disabled=busy||!dirty||active==='owner';
   }
   function render(){
    catalogue.replaceChildren();
    const q=search.value.trim().toLocaleLowerCase(),g=groups.get(group.value);
    for(const s of snapshot.sources){
     if(g&&!g.has(s.sourceId))continue;
     if(q&&!(s.source+' '+s.id).toLocaleLowerCase().includes(q))continue;
     const label=el('label'),check=el('input');check.type='checkbox';check.checked=selected.has(s.sourceId);check.disabled=busy||active==='owner';
     check.onchange=()=>{if(check.checked)selected.add(s.sourceId);else selected.delete(s.sourceId);updateCount();};
     const span=el('span',s.source);span.append(el('small',s.id+' · '+s.count.toLocaleString(document.documentElement.lang)));label.append(check,span);catalogue.append(label);
    }
    updateCount();
   }
   const change=(ids:Iterable<number>,grant:boolean)=>{if(busy||active==='owner')return;for(const id of ids){if(grant)selected.add(id);else selected.delete(id);}render();};
   function setUser(name:string){active=name;user.value=name;selected=baseline();render();status.textContent=name==='owner'?tr('Владелец всегда имеет полный доступ.'):tr('Права меняются только после подтверждения сохранения.');}
   function accounts(){user.replaceChildren(...snapshot.accounts.map(a=>new Option(a.user+(a.user==='owner'?tr(' (владелец)'):''),a.user)));}
   const save=button(tr('Сохранить права'),()=>void persist());
   const refresh=button(tr('Обновить'),()=>void reload());
   async function reload(){
    if(busy||(dirty&&!confirm(tr('Отменить несохранённые изменения и обновить?'))))return;
    busy=true;user.disabled=true;refresh.disabled=true;render();
    try{snapshot=await request<Snapshot>('access');accounts();setUser(active);status.textContent=tr('Актуальные права загружены.');void showHealth();}catch(e){status.textContent=String(e);}
    finally{busy=false;user.disabled=false;refresh.disabled=false;render();}
   }
   async function persist(){
    if(busy||!dirty||active==='owner'||!confirm(tr('Сохранить доступ для ')+active+': '+selected.size+tr(' словарей?')))return;
    busy=true;user.disabled=true;refresh.disabled=true;render();
    try{snapshot=await request<Snapshot>('access',{user:active,version:snapshot.version,sources:[...selected]});setUser(active);status.textContent=tr('Права сохранены. Новые запросы уже используют новую политику. Гостю нужно обновить страницу.');void showHealth();}
    catch(e){status.textContent=String(e);}
    finally{busy=false;user.disabled=false;refresh.disabled=false;render();}
   }
   user.onchange=()=>{if(dirty&&!confirm(tr('Отменить несохранённые изменения?'))){user.value=active;return;}setUser(user.value);};
   search.oninput=render;group.onchange=render;
   tools.append(user,search,group,button(tr('Все словари'),()=>change(snapshot.sources.map(s=>s.sourceId),true)),button(tr('Ни одного'),()=>change([...selected],false)),button(tr('Добавить группу'),()=>change(groups.get(group.value)||[],true)),button(tr('Убрать группу'),()=>change(groups.get(group.value)||[],false)));
   const actions=el('div');actions.className='admin-row';actions.append(save,refresh,button(tr('Журнал изменений'),()=>void showAudit()));
   async function showAudit(){
    auditContent.textContent=tr('Загружаю журнал…');
    try{const rows=await request<Audit[]>('audit');auditContent.replaceChildren(el('h3',tr('Последние 100 изменений')));
     const format=(rights:Rights)=>rights==='all'?tr('Все словари'):rights.map(id=>snapshot.sources.find(s=>s.sourceId===id)?.source||String(id)).join(', ')||tr('Нет словарей');
     for(const a of rows){const detail=el('details');detail.append(el('summary',new Date(a.changed_at).toLocaleString()+' · '+a.actor+' → '+a.target+' · v'+a.version),el('p',tr('Было: ')+format(a.old_rights)),el('p',tr('Стало: ')+format(a.new_rights)));auditContent.append(detail);}
     if(!rows.length)auditContent.append(el('p',tr('Изменений пока нет.')));
    }catch(e){auditContent.textContent=String(e);}
   }
   content.append(tools,count,catalogue,actions);
   accounts();setUser(snapshot.accounts.find(a=>a.user!=='owner')?.user||'owner');
  }catch(e){status.textContent=tr('Админка недоступна: ')+String(e);}
 }
}
