import {platinumPreference,savePlatinumPreference,platinumPreferencesAvailable,flushPreferences} from '../private/profile-storage';
import {tr} from './locale';

// Explicit URL switches remain useful for troubleshooting and old servers.
// Otherwise the saved account/device choice wins; new users get Platinum.
export function selectedPlatinum(){
 if(import.meta.env?.MODE==='desktop')return true;
 const forced=new URLSearchParams(location.search).get('platinum');
 return forced==='1'||forced!=='0'&&platinumPreference('pd-interface','platinum')==='platinum';
}
export function configureInterface(){
 const root=document.documentElement,on=selectedPlatinum();
 if(on){
  root.dataset.platinum='1';root.lang=platinumPreference('pd-lang','ru');document.title='Platinum Dict';
  document.head.querySelectorAll('link[rel="manifest"],link[rel="icon"],link[rel="apple-touch-icon"]').forEach(node=>node.remove());
  for(const [rel,href,type,sizes] of [['manifest','manifest.webmanifest','application/manifest+json',''],['icon','favicon-32.png','image/png','32x32'],['icon','icon-192.png','image/png','192x192'],['apple-touch-icon','apple-touch-icon.png','image/png','180x180']]){
   const link=document.createElement('link');link.rel=rel;link.href='./assets/platinum-brand/'+href;link.type=type;if(sizes)link.setAttribute('sizes',sizes);document.head.append(link);
  }
 }else{
  delete root.dataset.platinum;delete root.dataset.pdBoot;root.lang='ru';document.title='Словарь';
 }
 return on;
}
export function installInterfaceSwitch(on:boolean){
 const row=document.createElement('div');row.className='srow';
 const label=document.createElement('span'),value=document.createElement('span');
 label.className='pd-ui-label';value.className='pd-value';value.textContent=on?'Platinum':'Classic';
 label.append(tr('Интерфейс')+' · ',value);
 const note=document.createElement('small');note.textContent=tr('Можно вернуться в любой момент. Словари, наборы и карточки сохраняются.');label.append(note);
 const button=document.createElement('button');button.type='button';button.className='chip';button.id='pd-interface-switch';button.textContent=on?tr('Перейти в Classic'):tr('Перейти в Platinum');
 const status=document.createElement('small');status.setAttribute('role','status');label.append(status);
 button.onclick=async()=>{
  if(!confirm(tr('Интерфейс перезагрузится. Сохраните незавершённые правки перед переключением. Продолжить?')))return;
  button.disabled=true;const next=on?'classic':'platinum',url=new URL(location.href);
  if(platinumPreferencesAvailable()){
   savePlatinumPreference('pd-interface',next);
   if(!await flushPreferences()){status.textContent=tr('Не удалось сохранить выбор. Повторите.');button.disabled=false;return;}
   url.searchParams.delete('platinum');
   // Public localStorage may be denied. Preserve the explicit override then.
   if(platinumPreference('pd-interface','')!==next)url.searchParams.set('platinum',on?'0':'1');
  }else url.searchParams.set('platinum',on?'0':'1');
  location.assign(url.href);
 };
 row.append(label,button);document.getElementById('theme')?.closest('.srow')?.before(row);
}
