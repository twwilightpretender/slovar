'use strict';
const {app,BrowserWindow,clipboard,dialog,globalShortcut,ipcMain,screen,systemPreferences}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const native=require('./quick-native.cjs');
const shortcut='CommandOrControl+Alt+K';
const popup=path.join(__dirname,'..','dist','quick.html');

function installQuick({getWindow,allowed}){
  let owner,mini,stopCounter,busy=false,hotkey=false,pinned=true,english=false;
  let error='',model={},loaded=false,request=0,shortcutEpoch=0,deadline;
  const mac=process.platform==='darwin';
  const state=()=>({hotkey,doubleCopy:!!stopCounter,supported:native.supportsCounter,mac,error});
  function reset(){
    shortcutEpoch++;
    stopCounter?.();
    stopCounter=undefined;
    if(hotkey)globalShortcut.unregister(shortcut);
    hotkey=false;
    mini?.destroy();
    model={};
    error='';
  }
  app.on('will-quit',reset);
  function track(){
    const current=getWindow();
    if(owner===current)return;
    owner=current;
    current.once('closed',reset);
    current.webContents.on('did-start-navigation',event=>{
      if(event.isMainFrame&&!event.isSameDocument)reset();
    });
    current.webContents.on('render-process-gone',reset);
  }
  function paint(){
    if(!mini||!loaded)return;
    mini.webContents.send('quick:paint',{...model,id:request,pinned,english,mac});
  }
  function reveal(activate){
    if(!loaded||!mini)return;
    if(mini.isMinimized())mini.restore();
    if(activate){mini.show();mini.focus();}
    else if(!mini.isVisible())mini.showInactive();
    else if(pinned)mini.moveTop();
    paint();
  }
  function present(activate){
    if(mini)return reveal(activate);
    const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const width=Math.min(area.width,430),height=Math.min(area.height,542);
    const win=new BrowserWindow({
      title:'Platinum Dict',autoHideMenuBar:true,show:false,width,height,
      x:area.x+Math.max(0,area.width-width-22),y:area.y+Math.max(0,Math.round((area.height-height)/3)),
      minWidth:320,minHeight:280,alwaysOnTop:pinned,backgroundColor:'#f6f7fa',
      webPreferences:{partition:'platinum-quick',sandbox:true,contextIsolation:true,nodeIntegration:false,
        webSecurity:true,webviewTag:false,preload:path.join(__dirname,'quick-preload.cjs')}
    });
    mini=win;
    loaded=false;
    win.setMenuBarVisibility(false);
    const contents=win.webContents;
    contents.session.setPermissionRequestHandler((_w,_p,answer)=>answer(false));
    contents.session.setPermissionCheckHandler(()=>false);
    contents.setWindowOpenHandler(()=>({action:'deny'}));
    contents.on('will-navigate',event=>event.preventDefault());
    win.on('closed',()=>{
      if(mini!==win)return;
      clearTimeout(deadline);
      mini=undefined;model={};loaded=false;request++;
    });
    contents.once('did-finish-load',()=>{
      if(mini!==win)return;
      loaded=true;
      reveal(activate);
    });
    win.loadFile(popup).catch(()=>{if(!win.isDestroyed())win.destroy();});
  }
  function lookup(raw,activate=false,empty='empty'){
    if(!getWindow()||getWindow().isDestroyed())return;
    const word=native.shortPhrase(raw),id=++request;
    clearTimeout(deadline);
    model={word,focus:activate,status:word?'loading':empty};
    present(activate);
    if(!word)return;
    deadline=setTimeout(()=>{
      if(request===id){model={word,status:'error'};paint();}
    },10000);
    getWindow().webContents.send('quick:lookup',id,word);
  }
  async function selected(){
    if(!hotkey||busy)return;
    busy=true;
    const epoch=shortcutEpoch,id=request;
    try{
      const word=await native.selection(clipboard).catch(()=>'');
      if(hotkey&&epoch===shortcutEpoch&&id===request)lookup(word,true,'selection');
    }finally{busy=false;}
  }
  function open(){
    if(!getWindow()||getWindow().isDestroyed())return;
    track();
    if(mini)reveal(true);
    else lookup('',true);
  }
  function fromPopup(event){
    return mini&&event.sender===mini.webContents&&event.senderFrame&&
      event.senderFrame===mini.webContents.mainFrame&&event.senderFrame.url===pathToFileURL(popup).href;
  }
  ipcMain.on('quick:query',(event,word)=>{
    if(fromPopup(event))lookup(word,true,'invalid');
  });
  ipcMain.on('quick:pin',event=>{
    if(!fromPopup(event))return;
    mini.setAlwaysOnTop(!pinned);
    pinned=mini.isAlwaysOnTop();
    paint();
  });
  ipcMain.on('quick:select',(event,id,index)=>{
    const main=getWindow();
    if(!fromPopup(event)||!main||main.isDestroyed()||model.status!=='results'||id!==request||
      !Number.isInteger(index)||index<0||index>=model.entries.length)return;
    if(main.isMinimized())main.restore();
    mini.hide();
    main.show();main.focus();
    main.webContents.send('quick:selected',id,index);
  });
  ipcMain.on('quick:reply',(event,id,rows)=>{
    try{allowed(event);}catch{return;}
    if(id!==request||!mini||model.status!=='loading')return;
    clearTimeout(deadline);
    const entries=[];
    if(Array.isArray(rows)){
      for(const row of rows.slice(0,16)){
        if(typeof row?.source!=='string'||typeof row.heading!=='string'||typeof row.text!=='string')continue;
        entries.push({source:row.source.slice(0,150),heading:row.heading.slice(0,120),text:row.text.slice(0,2500)});
      }
    }
    model={word:model.word,status:rows===null?'offline':rows===false?'error':entries.length?'results':'missing',entries};
    paint();
  });
  ipcMain.handle('quick:state',event=>{allowed(event);track();return state();});
  ipcMain.handle('quick:open',event=>{allowed(event);track();open();});
  ipcMain.handle('quick:configure',async(event,patch)=>{
    allowed(event);track();
    error='';
    if(typeof patch?.english==='boolean'){english=patch.english;paint();}
    if(typeof patch?.hotkey==='boolean'&&patch.hotkey!==hotkey){
      shortcutEpoch++;
      if(hotkey){globalShortcut.unregister(shortcut);hotkey=false;}
      else{
        try{hotkey=globalShortcut.register(shortcut,selected);}catch{hotkey=false;}
        if(!hotkey)error='conflict';
        else if(mac&&!systemPreferences.isTrustedAccessibilityClient(true))error='access';
      }
    }
    if(typeof patch?.doubleCopy==='boolean'&&patch.doubleCopy!==!!stopCounter){
      if(stopCounter){stopCounter();stopCounter=undefined;}
      else if(native.supportsCounter){
        const {response}=await dialog.showMessageBox(getWindow(),{
          type:'question',title:'Platinum Dict',cancelId:0,defaultId:0,
          message:english?'Enable double copy for this session?':'Включить двойное копирование до закрытия приложения?',
          detail:english?'Platinum checks newly copied text locally, including from other apps. Copy a word twice within one second to look it up. No clipboard history is saved.':
            'Platinum будет локально проверять новый текст в буфере обмена, в том числе из других программ. Скопируйте одно и то же слово дважды за секунду, чтобы открыть перевод. История копий не сохраняется.',
          buttons:english?['Cancel','Enable']:['Отмена','Включить']
        });
        if(response!==1||stopCounter)return state();
        allowed(event);
        const pair=native.doubleCopy({read:()=>native.clipboardPhrase(clipboard,process.platform),
          lookup:word=>lookup(word,false)});
        function unavailable(){
          error='counter';
          stopCounter?.();stopCounter=undefined;
          const win=getWindow();
          if(win&&!win.isDestroyed())void dialog.showMessageBox(win,{type:'warning',message:english?
            'Double copy is unavailable. Use the mini dictionary or global shortcut.':
            'Двойное копирование недоступно. Откройте мини-словарь через меню или горячей клавишей.'});
        }
        try{
          const stop=native.changes(pair.change,unavailable);
          stopCounter=()=>{pair.stop();stop();};
        }catch{unavailable();}
      }
    }
    return state();
  });
  return {open};
}
module.exports={installQuick};
