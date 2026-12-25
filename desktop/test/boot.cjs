// Dev-only Electron entry point. Production packages deliberately exclude test/.
const {app,dialog,session,Menu}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const profile=process.env.PLATINUM_TEST_PROFILE;
if(!profile||app.isPackaged)throw Error('Use an isolated test profile');
app.setPath('userData',profile);
app.commandLine.appendSwitch('remote-debugging-port','0');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-dev-shm-usage');
dialog.showOpenDialog=async(_win,options)=>({
  canceled:false,filePaths:[options.properties.includes('openDirectory')?
    process.env.PLATINUM_TEST_FOLDER:path.join(profile,'отрывок été.txt')]
});
dialog.showSaveDialog=async(_win,options)=>({
  canceled:false,filePath:path.join(profile,path.basename(options.defaultPath))
});
dialog.showMessageBox=async(_win,options)=>{
  console.log('message',options?.message,options?.detail);
  return {response:1};
};
app.on('browser-window-created',(_,win)=>{
  win.webContents.on('console-message',details=>{
    if(details.level!=='info')console.log('renderer',details.message?.slice(0,320),details.lineNumber);
  });
  win.webContents.on('did-fail-load',(_,code,details)=>console.log('load',code,details));
});
require('../main.cjs');
app.whenReady().then(()=>{
  // CDP input is delivered to the renderer, bypassing native accelerators.
  process.on('SIGUSR2',()=>{
    const workingSet=app.getAppMetrics().reduce((sum,p)=>sum+p.memory.workingSetSize,0);
    fs.writeFileSync(path.join(profile,'working-set-kib'),String(workingSet));
    const file=Menu.getApplicationMenu().items.find(i=>i.label==='Файл');
    file.submenu.items[0].click();
  });
  session.defaultSession.on('will-download',(event,item)=>{
    console.log('download',item.getFilename(),event.defaultPrevented);
    if(!event.defaultPrevented)item.setSavePath(path.join(profile,item.getFilename()));
  });
  session.defaultSession.webRequest.onCompleted({urls:['<all_urls>']},d=>{
    if(/^https?:/.test(d.url)&&!d.url.startsWith('https://platinum.invalid/'))
      fs.appendFileSync(path.join(profile,'external.log'),d.url+'\n');
  });
});
