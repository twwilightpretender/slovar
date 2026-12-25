'use strict';
const {app, BrowserWindow, Menu, dialog, ipcMain, session, net} = require('electron');
const path = require('node:path');
const {library,isBook} = require('./runtime/library.cjs');
const {route,home,isMain} = require('./runtime/protocol.cjs');
const {savePdf}=require('./runtime/save.cjs');
const mac=process.platform==='darwin';
app.setName('Platinum Dict');
app.setAppUserModelId('org.platinumdict.desktop');
const assets=path.join(__dirname,'dist');
let window, help, sessionFiles;
let listening=false;
const startup=[];
function show(){
  if(!window || window.isDestroyed())return;
  if(window.isMinimized())window.restore();
  window.show();
  window.focus();
}
function dispatch(item){
  if(listening && window && !window.isDestroyed())window.webContents.send('platinum:command',item);
  else startup.push(item);
}
function command(action){dispatch({action});show();}
function openPath(file){
  if(!isBook(file)||!path.isAbsolute(file))return;
  // Do not open network shares supplied as command-line arguments.
  if(process.platform==='win32'&&/^[\\/]{2}/.test(file))return;
  bookEvent(file);
}
function fromArgs(argv,cwd){
  for(const arg of argv.slice(app.isPackaged?1:2)){
    if(arg.startsWith('-')||!isBook(arg)||/^\w+:\/\//.test(arg))continue;
    openPath(path.resolve(cwd,arg));
  }
}
function allowed(event){
  const sender=event.senderFrame;
  if(!window||window.isDestroyed()||event.sender!==window.webContents||
     !sender||sender!==window.webContents.mainFrame||!isMain(sender.url))throw Error('Unavailable');
}
function report(error){
  const text=error.code ? 'Проверьте доступ к файлу или папке и подключите её заново.' : error.message;
  dialog.showMessageBox(window,{type:'warning',message:'Platinum Dict',detail:text}).catch(()=>{});
}
function handle(name,callback){
  ipcMain.handle('platinum:'+name,async event=>{
    allowed(event);
    try{return await callback();}
    catch(error){report(error);return null;}
  });
}
function wireFiles(){
  let scanning=false;
  async function folder(resume){
    if(scanning)return null;
    scanning=true;
    try{
      if(resume)return await sessionFiles.resume();
      const choice=await dialog.showOpenDialog(window,{title:'Папка со словарями',properties:['openDirectory']});
      if(!choice.canceled&&choice.filePaths[0])return await sessionFiles.select(choice.filePaths[0]);
    }finally{scanning=false;}
    return null;
  }
  handle('folder',()=>folder(false));
  handle('resume',()=>folder(true));
  handle('forget',async()=>{
    if(scanning)return false;
    const answer=await dialog.showMessageBox(window,{type:'question',message:'Отключить папку словарей?',
      detail:'Книги, файлы и прогресс останутся на месте.',buttons:['Отмена','Отключить'],cancelId:0,defaultId:0});
    if(answer.response!==1)return false;
    await sessionFiles.forget();
    return true;
  });
  let saving=false;
  ipcMain.handle('platinum:save-pdf',async (event,name,bytes)=>{
    allowed(event);
    if(saving)return false;
    saving=true;
    try{return await savePdf(dialog,window,app.getPath('documents'),name,bytes);}
    catch(error){report(error);return false;}
    finally{saving=false;}
  });
  handle('open',async()=>{
    const choice=await dialog.showOpenDialog(window,{title:'Открыть книгу',properties:['openFile'],
      filters:[{name:'Книги',extensions:['pdf','epub','txt']}]});
    if(choice.canceled||!choice.filePaths[0])return null;
    return sessionFiles.book(choice.filePaths[0]);
  });
  handle('start',()=>{
    listening=true;
    const commands=startup.splice(0);
    for(const item of commands)dispatch(item);
    return commands.length;
  });
  // Pending OS file events stay in the main process. No path argument or
  // general-purpose file reader is exposed through the isolated preload.
  handle('next',async()=>{
    const file=books.shift();
    return file?sessionFiles.book(file):null;
  });
}
const books=[];
function bookEvent(file){books.push(file);command('import');}
function helpWindow(){
  if(help&&!help.isDestroyed()){help.show();help.focus();return;}
  help=new BrowserWindow({title:'Platinum Dict · Справка',width:900,height:780,autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  help.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  help.webContents.on('will-navigate',e=>e.preventDefault());
  help.on('closed',()=>{help=null;});
  void help.loadURL(home+'help.html');
}
function menu(){
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac?[{role:'appMenu'}]:[]),
    {label:'Файл',submenu:[
      {label:'Открыть книгу…',accelerator:'CmdOrCtrl+O',click:()=>command('book')},
      {label:'Подключить папку словарей…',accelerator:'CmdOrCtrl+Shift+O',click:()=>command('folder')},
      {label:'Отключить папку…',click:()=>command('forget')},
      {type:'separator'},{role:mac?'close':'quit',label:mac?'Закрыть окно':'Выйти'}
    ]},
    {label:'Правка',submenu:['undo','redo','cut','copy','paste','selectAll'].map((role,i)=>({role,label:['Отменить','Повторить','Вырезать','Копировать','Вставить','Выделить всё'][i]}))},
    {label:'Вид',submenu:[{role:'zoomIn',label:'Крупнее'},{role:'zoomOut',label:'Мельче'},{role:'resetZoom',label:'Исходный размер'},{role:'togglefullscreen',label:'Во весь экран'}]},
    {label:'Справка',submenu:[
      {label:'Знакомство и перенос данных',click:()=>command('welcome')},
      {label:'Руководство',accelerator:'F1',click:helpWindow},
      {label:'О программе',click:()=>dialog.showMessageBox({message:'Platinum Dict '+app.getVersion(),detail:'Предварительная версия для компьютера. Словари и книги открываются на этом устройстве.'})}
    ]}
  ]));
}
function create(){
  listening=false;
  const win=new BrowserWindow({
    title:'Platinum Dict',width:1280,height:860,minWidth:760,minHeight:560,show:false,
    backgroundColor:'#1d1b25',icon:path.join(assets,'app-icon-512.png'),
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      webviewTag:false,preload:path.join(__dirname,'preload.cjs')}
  });
  window=win;
  win.once('ready-to-show',show);
  win.on('closed',()=>{listening=false;window=null;if(help&&!help.isDestroyed())help.close();});
  const contents=win.webContents;
  contents.on('will-navigate',e=>{if(!isMain(e.url))e.preventDefault();});
  contents.on('did-start-navigation',details=>{
    if(details.isMainFrame&&!details.isSameDocument)listening=false;
  });
  contents.setWindowOpenHandler(({url})=>{
    if(url===home+'help.html')helpWindow();
    return {action:'deny'};
  });
  void win.loadURL(home);
}

if (!app.requestSingleInstanceLock())app.quit();
else{
  app.on('open-file',(e,file)=>{e.preventDefault();openPath(file);if(app.isReady()&&!window)create();});
  app.on('second-instance',(_event,argv,cwd)=>{if(!window&&app.isReady())create();fromArgs(argv,cwd);show();});
  app.on('activate',()=>{if(!window&&app.isReady())create();else show();});
  app.on('window-all-closed',()=>{if(!mac)app.quit();});
  fromArgs(process.argv,process.cwd());
  app.whenReady().then(()=>{
    const ses=session.defaultSession;
    sessionFiles=library(app.getPath('userData'));
    // A standard origin keeps IndexedDB, Web Locks and Cache Storage working.
    // The entire HTTPS handler resolves bundled files only. It never uses DNS.
    ses.protocol.handle('https',route(assets,sessionFiles,url=>net.fetch(url)));
    ses.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
    ses.setPermissionCheckHandler(()=>false);
    ses.webRequest.onBeforeRequest({urls:['http://*/*','ws://*/*','wss://*/*']},(_details,done)=>done({cancel:true}));
    ses.on('will-download',(event,item,source)=>{
      const url=item.getURL();
      if(source!==window?.webContents||!url.startsWith('blob:'+home)){event.preventDefault();return;}
      const name=path.basename(item.getFilename());
      if(!/\.(txt|json|slovar-archive|csv|zip|html|tsv|md)$/i.test(name)){event.preventDefault();return;}
      item.setSaveDialogOptions({title:'Сохранить копию',defaultPath:path.join(app.getPath('documents'),name)});
    });
    wireFiles();menu();create();
  }).catch(error=>{console.error(error);app.quit();});
}
