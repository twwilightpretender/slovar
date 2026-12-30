import {createPublicAnalytics,CONSENT_KEY,ID_KEY,BASIC_KEY} from '../../analytics/public-analytics.mjs';
import {uiEnglish} from './locale';

const endpoint=import.meta.env.PROD&&import.meta.env.MODE!=='desktop'&&import.meta.env.MODE!=='private-unified'&&import.meta.env.MODE!=='private'
  ? import.meta.env.VITE_PUBLIC_ANALYTICS_ENDPOINT : undefined;
export const publicTelemetry=createPublicAnalytics({endpoint,defaultBasic:true});
const text=(en:boolean,ru:string,eng:string)=>en?eng:ru;
let installed=false,update=()=>{};
function sample(){
 if(!publicTelemetry.enabled)return;
 publicTelemetry.record(document.documentElement.dataset.platinum==='1'?'shell_platinum':'shell_classic');
 // Device classification is optional, only with explicit audience consent.
 if(publicTelemetry.uniqueEnabled)publicTelemetry.record(matchMedia('(max-width: 820px), (pointer: coarse)').matches?'device_mobile':'device_desktop');
}
export function installPublicAnalyticsSettings(){
 if(installed||!publicTelemetry.available)return;installed=true;
 const settings=document.getElementById('settings');
 if(!settings)return;
 const en=uiEnglish(),section=document.createElement('section');section.id='public-analytics-settings';
 const title=document.createElement('h3');title.className='pd-ui-label';title.textContent=text(en,'Статистика приложения','App usage statistics');
 const description=document.createElement('p');description.className='pd-value';
 description.textContent=text(en,
  'По умолчанию отправляются только общие счётчики работы приложения владельцу Platinum Dict (сервер 144.31.183.52). Без идентификаторов, слов, текстов, файлов, аккаунтов или индивидуальной истории. IP не сохраняется в аналитической базе. Можно отключить сбор здесь без потери функций. Учитываются настройки DNT/GPC. Счётчики хранятся до 365 дней.',
  'By default only aggregate usage counts are sent to the Platinum Dict owner (server 144.31.183.52). No identifiers, words, texts, filenames, accounts or individual history. IP addresses are not stored in the analytics database. Disable sharing here without losing functionality. DNT/GPC are respected. Counts are retained for up to 365 days.');
 function control(id:string,labelText:string){
  const row=document.createElement('div');row.className='srow';
  const label=document.createElement('label');label.className='pd-ui-label';label.htmlFor=id;label.textContent=labelText;
  const sw=document.createElement('label');sw.className='sw';
  const input=document.createElement('input');input.type='checkbox';input.id=id;sw.append(input,document.createElement('span'));row.append(label,sw);return {row,input};
 }
 const basic=control('public-analytics-basic',text(en,'Статистика использования','Usage statistics'));
 const unique=control('public-analytics-optin',text(en,'Учёт уникальных браузеров (необязательно)','Unique browser measurement (optional)'));
 const explanation=document.createElement('p');explanation.className='pd-value';
 explanation.textContent=text(en,
  'Только при отдельном согласии создаётся случайный идентификатор браузера для оценки уникальной и возвращающейся аудитории. Его защищённое производное и дни активности хранятся на сервере до 90 дней бездействия. Отказ удаляет локальный идентификатор и прекращает его передачу; ранее принятые данные истекают по сроку хранения.',
  'Only with separate consent is a random browser identifier created to estimate unique and returning audiences. Its protected derivative and activity days are retained for up to 90 days of inactivity. Withdrawal deletes the local identifier and stops transmitting it; previously received observations expire under the retention policy.');
 const status=document.createElement('small');status.setAttribute('role','status');status.className='pd-value';
 update=()=>{basic.input.checked=publicTelemetry.enabled;unique.input.checked=publicTelemetry.uniqueEnabled;unique.input.disabled=!publicTelemetry.enabled;status.textContent=publicTelemetry.enabled?text(en,'Общие счётчики включены.','Aggregate counts enabled.'):text(en,'Сбор выключен.','Sharing disabled.');const notice=document.getElementById('public-analytics-notice');if(notice)notice.textContent=publicTelemetry.enabled?text(en,'Статистика: вкл. · Конфиденциальность','Statistics: on · Privacy'):text(en,'Статистика: выкл. · Конфиденциальность','Statistics: off · Privacy');};
 basic.input.addEventListener('change',()=>{const was=publicTelemetry.enabled;publicTelemetry.setBasicEnabled(basic.input.checked);if(publicTelemetry.enabled&&!was){sample();void publicTelemetry.flush();}update();});
 unique.input.addEventListener('change',()=>{publicTelemetry.setEnabled(unique.input.checked);if(publicTelemetry.uniqueEnabled){sample();void publicTelemetry.flush();}update();});
 section.append(title,description,basic.row,explanation,unique.row,status);settings.append(section);
 if(publicTelemetry.restore()){sample();void publicTelemetry.flush();}update();
 window.addEventListener('storage',e=>{if(e.key===null||e.key===ID_KEY||e.key===CONSENT_KEY||e.key===BASIC_KEY){const was=publicTelemetry.enabled;publicTelemetry.sync();if(!was&&publicTelemetry.enabled){sample();void publicTelemetry.flush();}update();}});
 for(const event of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(event,e=>{if(e.isTrusted)publicTelemetry.activity();},{passive:true,capture:true});
 document.addEventListener('visibilitychange',()=>{publicTelemetry.visibilityChanged();if(document.visibilityState==='hidden')void publicTelemetry.flush();});
 window.addEventListener('pagehide',()=>{void publicTelemetry.flush();});
 document.addEventListener('click',e=>{if(!e.isTrusted||!(e.target instanceof Element))return;const el=e.target.closest<HTMLElement>('#settingsbtn,#reader-open,#coverage-open,#reader-coverage,#fr-open,[data-workspace-action]');if(!el)return;const map:Record<string,string>={settingsbtn:'settings','reader-open':'reader','coverage-open':'coverage','reader-coverage':'coverage','fr-open':'linguistics',dictionary:'search',fr:'linguistics',de:'linguistics',en:'linguistics',reader:'reader',library:'library',compare:'compare'};const key=el.dataset.workspaceAction||el.id;if(Object.hasOwn(map,key))publicTelemetry.record('mode_'+map[key]);},{capture:true,passive:true});
 window.addEventListener('pageshow',()=>{publicTelemetry.sync();update();});
}
export function publicAnalyticsNotice(en:boolean,open:()=>void){
 const button=document.createElement('button');button.type='button';button.className='pd-back';button.id='public-analytics-notice';
 button.textContent=text(en,publicTelemetry.enabled?'Статистика: вкл. · Конфиденциальность':'Статистика: выкл. · Конфиденциальность',publicTelemetry.enabled?'Statistics: on · Privacy':'Statistics: off · Privacy');
 button.onclick=()=>{open();document.querySelector<HTMLButtonElement>('#settings [data-group=data]')?.click();document.getElementById('public-analytics-settings')?.scrollIntoView({block:'center'});document.getElementById('public-analytics-basic')?.focus({preventScroll:true});};
 return button;
}
