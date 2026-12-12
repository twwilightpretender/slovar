import {createPublicAnalytics,CONSENT_KEY,ID_KEY} from '../../analytics/public-analytics.mjs';
import {uiEnglish} from './locale';

// The collector URL is public, never a secret. Unconfigured builds and private mode send nothing.
const endpoint=import.meta.env.PROD&&import.meta.env.MODE!=='private-unified'&&import.meta.env.MODE!=='private'
  ? import.meta.env.VITE_PUBLIC_ANALYTICS_ENDPOINT : undefined;
export const publicTelemetry=createPublicAnalytics({endpoint});
const text=(en:boolean,ru:string,eng:string)=>en?eng:ru;
let installed=false,update=()=>{};
function sample(){
 if(!publicTelemetry.enabled)return;
 publicTelemetry.record(matchMedia('(max-width: 820px), (pointer: coarse)').matches?'device_mobile':'device_desktop');
 publicTelemetry.record(document.documentElement.dataset.platinum==='1'?'shell_platinum':'shell_classic');
}
export function installPublicAnalyticsSettings(){
 if(installed||!publicTelemetry.available)return;installed=true;
 const settings=document.getElementById('settings');
 if(!settings)return;
 const en=uiEnglish(),section=document.createElement('section');section.id='public-analytics-settings';
 const title=document.createElement('h3');title.className='pd-ui-label';title.textContent=text(en,'Статистика приложения','App usage statistics');
 const description=document.createElement('p');description.className='pd-value';
 description.textContent=text(en,
  'Добровольно отправлять сводные счётчики использования и случайный идентификатор браузера владельцу Platinum Dict (принимающий сервис 144.31.183.52). Считаются запуски, сессии, активное время, запросы, открытия статей, языки, известные словарные семейства, разделы, тип устройства и оболочка. Не отправляются слова, тексты, имена локальных файлов или аккаунты. IP не сохраняется в аналитической базе. Идентификатор хранится в браузере; сервер хранит его защищённое производное и дни активности до 90 дней бездействия, общие счётчики — до 365 дней. Отказ удаляет локальный идентификатор и прекращает отправку; ранее принятые данные хранятся до истечения сроков. Это оценка числа браузеров, не людей. Можно отказаться без потери функций.',
  'Optionally send coarse usage counts and a random browser identifier to the Platinum Dict owner (collector 144.31.183.52). Counts cover starts, sessions, active time, searches, article views, languages, recognized dictionary families, sections, device category and interface. No words, texts, local filenames or accounts are sent. IP addresses are not stored in the analytics database. The browser stores a random identifier; the server retains a protected derivative and activity days for up to 90 days of inactivity, aggregate counts for up to 365 days. Withdrawal deletes the local identifier and stops sending; previously accepted data expire according to retention. This estimates browsers, not people. Declining does not limit app features.');
 const controls=document.createElement('div');controls.className='srow';
 const label=document.createElement('label');label.className='pd-ui-label';label.htmlFor='public-analytics-optin';label.textContent=text(en,'Участвовать в статистике','Share usage statistics');
 const sw=document.createElement('label');sw.className='sw';
 const input=document.createElement('input');input.type='checkbox';input.id='public-analytics-optin';sw.append(input,document.createElement('span'));controls.append(label,sw);
 const status=document.createElement('small');status.setAttribute('role','status');status.className='pd-value';
 update=()=>{input.checked=publicTelemetry.enabled;status.textContent=publicTelemetry.enabled?text(en,'Сбор разрешён.','Sharing enabled.'):text(en,'Сбор выключен.','Sharing disabled.');};
 input.addEventListener('change',()=>{const was=publicTelemetry.enabled;publicTelemetry.setEnabled(input.checked);if(publicTelemetry.enabled&&!was){sample();void publicTelemetry.flush();}update();});
 section.append(title,description,controls,status);settings.append(section);
 if(publicTelemetry.restore()){sample();void publicTelemetry.flush();}update();
 window.addEventListener('storage',e=>{if(e.key===null||e.key===ID_KEY||e.key===CONSENT_KEY){const was=publicTelemetry.enabled;publicTelemetry.sync();if(!was&&publicTelemetry.enabled){sample();void publicTelemetry.flush();}update();}});
 for(const event of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(event,e=>{if(e.isTrusted)publicTelemetry.activity();},{passive:true,capture:true});
 document.addEventListener('visibilitychange',()=>{publicTelemetry.visibilityChanged();if(document.visibilityState==='hidden')void publicTelemetry.flush();});
 window.addEventListener('pagehide',()=>{void publicTelemetry.flush();});
 document.addEventListener('click',e=>{if(!e.isTrusted||!(e.target instanceof Element))return;const el=e.target.closest<HTMLElement>('#settingsbtn,#reader-open,#coverage-open,#reader-coverage,#fr-open,[data-workspace-action]');if(!el)return;const map:Record<string,string>={settingsbtn:'settings','reader-open':'reader','coverage-open':'coverage','reader-coverage':'coverage','fr-open':'linguistics',dictionary:'search',fr:'linguistics',de:'linguistics',en:'linguistics',reader:'reader',library:'library',compare:'compare'};const key=el.dataset.workspaceAction||el.id;if(Object.hasOwn(map,key))publicTelemetry.record('mode_'+map[key]);},{capture:true,passive:true});
 window.addEventListener('pageshow',()=>{publicTelemetry.sync();update();});
}
export function publicAnalyticsNotice(en:boolean,open:()=>void){
 const button=document.createElement('button');button.type='button';button.className='pd-back';button.id='public-analytics-notice';
 button.textContent=text(en,'Статистика · конфиденциальность','Usage statistics · privacy');
 button.onclick=()=>{open();document.getElementById('public-analytics-settings')?.scrollIntoView({block:'center'});document.getElementById('public-analytics-optin')?.focus({preventScroll:true});};
 return button;
}
