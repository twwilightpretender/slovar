'use strict';
const fs=require('node:fs');
const path=require('node:path');
const storeName='desktop-window.json';

function windowState(profile,screen){
  const filename=path.join(profile,storeName);
  let state={width:1280,height:860};
  try{
    const rect=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(['x','y','width','height'].every(k=>Number.isSafeInteger(rect[k]))&&rect.width>=760&&rect.height>=560){
      const {x,y,width,height}=screen.getDisplayMatching(rect).workArea;
      const w=Math.min(rect.width,width),h=Math.min(rect.height,height);
      state={x:Math.max(x,Math.min(x+width-w,rect.x)),y:Math.max(y,Math.min(y+height-h,rect.y)),width:w,height:h};
      if(rect.maximized===true)state.maximized=true;
    }
  }catch{/* First visit or damaged window preferences. */}
  return {state,save(win){
    try{
      const data={...win.getNormalBounds(),maximized:win.isMaximized()};
      fs.writeFileSync(filename+'.tmp',JSON.stringify(data),{mode:0o600});
      fs.renameSync(filename+'.tmp',filename);
    }catch{/* Keep the previous bounds if the profile is read-only. */}
  }};
}

// One observer per real directory. Never follow symlinks or monitor the
// user's home folder on its own. The renderer only receives a change signal.
function observe(dirs,changed){
  const watchers=[];
  let timer;
  function notify(){
    clearTimeout(timer);
    timer=setTimeout(()=>changed(),1400);
    timer.unref();
  }
  for(const dir of dirs){
    try{
      const watcher=fs.watch(dir,{persistent:false},(_event,file)=>{
        if(!file||!file.startsWith('.'))notify();
      });
      watcher.on('error',()=>{watcher.close();notify();});
      watchers.push(watcher);
    }catch{/* Removable drive or OS watcher limit. Manual refresh remains available. */}
  }
  return ()=>{clearTimeout(timer);for(const w of watchers)w.close();};
}
module.exports={windowState,observe};
