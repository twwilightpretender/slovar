'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=name=>()=>ipcRenderer.invoke('platinum:'+name);
contextBridge.exposeInMainWorld('platinumDesktop',{
  openFolder:invoke('folder'),resumeFolder:invoke('resume'),forgetFolder:invoke('forget'),
  openBook:invoke('open'),nextBook:invoke('next'),
  savePdf:(name,bytes)=>ipcRenderer.invoke('platinum:save-pdf',name,bytes),
  listen(callback){
    ipcRenderer.on('platinum:command',(_event,item)=>callback(item.action));
    return ipcRenderer.invoke('platinum:start');
  }
});
