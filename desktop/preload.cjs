'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// The boot script applies the saved language before DOMContentLoaded.
// Follow the applied workspace locale, not a pending launcher preview.
window.addEventListener('DOMContentLoaded',()=>{
  ipcRenderer.send('platinum:locale',document.documentElement.lang==='en'?'en':'ru');
},{once:true});
const invoke=name=>()=>ipcRenderer.invoke('platinum:'+name);
contextBridge.exposeInMainWorld('platinumDesktop',{
  speak:request=>ipcRenderer.invoke('platinum:speak',request),silence:invoke('silence'),
  fault:kind=>ipcRenderer.send('platinum:fault',kind),
  openFolder:invoke('folder'),resumeFolder:invoke('resume'),forgetFolder:invoke('forget'),
  starter:invoke('starter'),showStarter:invoke('show-starter'),
  backup:json=>ipcRenderer.invoke('platinum:backup',json),
  checkBackups:invoke('backup-scan'),obsidian:request=>ipcRenderer.invoke('platinum:obsidian',request),
  backupInfo:invoke('backup-info'),backups:invoke('backups'),
  updateInfo:invoke('update-info'),updateToggle:invoke('update-toggle'),updateCheck:invoke('update-check'),
  openBook:invoke('open'),nextBook:invoke('next'),
  saveAnki:cards=>ipcRenderer.invoke('platinum:save-anki',cards),
  savePdf:(name,bytes)=>ipcRenderer.invoke('platinum:save-pdf',name,bytes),
  listen(callback){
    ipcRenderer.on('platinum:command',(_event,item)=>callback(item.action));
    return ipcRenderer.invoke('platinum:start');
  }
});
contextBridge.exposeInMainWorld('platinumQuick',{
  state:()=>ipcRenderer.invoke('quick:state'),
  configure:patch=>ipcRenderer.invoke('quick:configure',patch),
  open:()=>ipcRenderer.invoke('quick:open'),
  listen:fn=>{ipcRenderer.on('quick:lookup',(_event,id,word)=>fn(id,word));},
  select:fn=>{ipcRenderer.on('quick:selected',(_event,id,index)=>fn(id,index));},
  reply:(id,entries)=>ipcRenderer.send('quick:reply',id,entries)
});
