/** Let the previous shell finish normally; never force-reload unsaved reading data. */
export async function registerPwaUpdates(){
  const registration=await navigator.serviceWorker.register('sw.js');
  const settings=document.getElementById('settings');
  const trigger=document.getElementById('settingsbtn');
  const notice=document.createElement('p');
  notice.id='pwa-update-notice';notice.setAttribute('role','status');notice.hidden=true;
  notice.textContent='Новая версия готова. Сохраните изменения, закройте все окна словаря и откройте приложение снова.';
  settings?.querySelector('.sethead')?.after(notice);
  const mark=document.createElement('span');mark.textContent=' · ↑';mark.hidden=true;
  mark.title='Новая версия готова';trigger?.append(mark);
  const sync=()=>{const waiting=!!registration.waiting&&!!navigator.serviceWorker.controller;notice.hidden=mark.hidden=!waiting;};
  const watch=(worker:ServiceWorker|null)=>worker?.addEventListener('statechange',()=>setTimeout(sync,0));
  registration.addEventListener('updatefound',()=>watch(registration.installing));
  navigator.serviceWorker.addEventListener('controllerchange',sync);
  watch(registration.installing);sync();
}
