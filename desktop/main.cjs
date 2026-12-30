'use strict';
const {app, BrowserWindow, Menu, dialog, ipcMain, session, net, screen, shell, clipboard} = require('electron');
const path = require('node:path');
const {label,exportDialogs}=require('./runtime/locale.cjs');
let language='ru';
const t=text=>label(text,language);
const {library,isBook} = require('./runtime/library.cjs');
const {route,home,isMain} = require('./runtime/protocol.cjs');
const {savePdf}=require('./runtime/save.cjs');
const {backups}=require('./runtime/backups.cjs');
const {windowState}=require('./runtime/session.cjs');
const {installStarter}=require('./runtime/starter.cjs');
const {inspectInstallation,resultDialog}=require('./runtime/self-test.cjs');
const {updates}=require('./runtime/updates.cjs');
const version=require('./package.json').version;
const mac=process.platform==='darwin';
// Prefer a smaller JS heap during multi-dictionary indexing.
app.commandLine.appendSwitch('js-flags','--optimize-for-size');
app.setName('Platinum Dict');
app.setAppUserModelId('org.platinumdict.desktop');
let assets=path.join(__dirname,'dist');
let updater,started=false,autoChecked=false;
let window, help, sessionFiles, health;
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
const voice=require('./runtime/speech.cjs').speaker();
const quick=require('./runtime/quick.cjs').installQuick({getWindow:()=>window,allowed});
function report(error){
  health.record('files');
  const text=error.code ? t('Проверьте доступ к файлу или папке и подключите её заново.') : t(error.message);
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
  const profile=app.getPath('userData');
  const copies=backups(profile);
  ipcMain.on('platinum:locale',(event,next)=>{
    try{allowed(event);}catch{return;}
    if((next!=='ru'&&next!=='en')||language===next)return;
    language=next;
    menu();
    if(help&&!help.isDestroyed())void help.loadURL(guide());
  });
  ipcMain.on('platinum:fault',(event,kind)=>{
    if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame)return;
    if(['book','dictionary','ui'].includes(kind))health.record(kind);
  });
  ipcMain.handle('platinum:speak',(event,request)=>{allowed(event);return voice.speak(request);});
  handle('silence',()=>voice.stop());
  handle('update-info',()=>({...updater.info(),appVersion:version}));
  handle('update-toggle',()=>updater.toggle());
  handle('update-check',async()=>{
    try{return await updater.run();}
    catch{health.record('update');return null;}
  });
  handle('backup-scan',()=>copies.inspect());
  handle('backup-info',()=>copies.latest());
  handle('backups',async()=>{await copies.latest();return shell.openPath(copies.dir);});
  ipcMain.handle('platinum:backup',async(event,json)=>{
    allowed(event);
    try{await copies.save(json);return await copies.latest();}
    catch{health.record('backup');return false;}
  });
  const starterPath=path.join(profile,'Dictionaries','Platinum-Start');
  const labelOrigin=info=>info?{...info,starter:sessionFiles.current()===starterPath}:null;
  let scanning=false;
  handle('starter',async()=>{
    if(scanning)return null;
    scanning=true;
    try{
      const current=sessionFiles.current();
      if(current&&current!==starterPath){
        const {response}=await dialog.showMessageBox(window,{type:'question',message:t('Переключиться на восемь бесплатных словарей?'),
          detail:t('Текущая папка останется на диске. Подключить её снова можно в меню «Файл».'),
          buttons:[t('Отмена'),t('Подключить')],cancelId:0,defaultId:1});
        if(response!==1)return null;
      }
      const root=await installStarter(profile,path.join(__dirname,'dist'),async()=>{
        const result=await dialog.showOpenDialog(window,{title:t('Выберите Platinum-Start-8.zip'),properties:['openFile'],
          filters:[{name:'Platinum-Start',extensions:['zip']}]});
        return result.canceled?null:result.filePaths[0];
      });
      return root?labelOrigin(await sessionFiles.select(root)):null;
    }finally{scanning=false;}
  });
  handle('show-starter',async()=>{
    const directory=path.join(profile,'Dictionaries','Platinum-Start');
    if(sessionFiles.current()===directory)return shell.openPath(directory);
  });
  async function folder(resume){
    if(scanning)return null;
    scanning=true;
    try{
      if(resume)return labelOrigin(await sessionFiles.resume());
      const choice=await dialog.showOpenDialog(window,{title:t('Папка со словарями'),properties:['openDirectory']});
      if(!choice.canceled&&choice.filePaths[0])return labelOrigin(await sessionFiles.select(choice.filePaths[0]));
    }finally{scanning=false;}
    return null;
  }
  handle('folder',()=>folder(false));
  let safe=health.safe;
  handle('resume',()=>{
    if(safe){safe=false;return null;}
    return folder(true);
  });
  handle('forget',async()=>{
    if(scanning)return false;
    const answer=await dialog.showMessageBox(window,{type:'question',message:t('Отключить папку словарей?'),
      detail:t('Книги, файлы и прогресс останутся на месте.'),buttons:[t('Отмена'),t('Отключить')],cancelId:0,defaultId:0});
    if(answer.response!==1)return false;
    await sessionFiles.forget();
    return true;
  });
  let saving=false;
  ipcMain.handle('platinum:obsidian',async(event,request)=>{
    allowed(event);
    if(saving)return null;
    saving=true;
    try{return await require('./runtime/obsidian.cjs').saveObsidian(exportDialogs(dialog,language),window,app.getPath('documents'),request);}
    catch(error){report(error);return null;}
    finally{saving=false;}
  });
  ipcMain.handle('platinum:save-anki',async(event,cards)=>{
    allowed(event);
    if(saving)return false;
    saving=true;
    try{return await require('./runtime/anki.cjs').saveAnki(exportDialogs(dialog,language),window,app.getPath('documents'),cards);}
    catch(error){report(error);return false;}
    finally{saving=false;}
  });
  ipcMain.handle('platinum:save-pdf',async (event,name,bytes)=>{
    allowed(event);
    if(saving)return false;
    saving=true;
    try{return await savePdf(exportDialogs(dialog,language),window,app.getPath('documents'),name,bytes);}
    catch(error){report(error);return false;}
    finally{saving=false;}
  });
  handle('open',async()=>{
    const choice=await dialog.showOpenDialog(window,{title:t('Открыть книгу'),properties:['openFile'],
      filters:[{name:t('Книги'),extensions:['pdf','epub','txt']}]});
    if(choice.canceled||!choice.filePaths[0])return null;
    return sessionFiles.book(choice.filePaths[0]);
  });
  handle('start',async()=>{
    await updater.acknowledge().catch(()=>{});
    if(!autoChecked){
      autoChecked=true;
      const checkClient=()=>{
        const {auto,busy,pending}=updater.info();
        if(!auto||busy||pending)return;
        void updater.run().then(info=>{
          if(info.pending)dispatch({action:'updated'});
        }).catch(()=>{/* No network is needed for normal use. */});
      };
      checkClient();
      setInterval(checkClient,8*60*60*1000).unref();
    }
    health.ready();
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
function guide(){return home+(language==='en'?'help.en.html':'help.html');}
function helpWindow(){
  if(help&&!help.isDestroyed()){help.show();help.focus();return;}
  help=new BrowserWindow({title:t('Platinum Dict · Справка'),width:900,height:780,autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  help.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  help.webContents.on('will-navigate',e=>e.preventDefault());
  help.on('closed',()=>{help=null;});
  void help.loadURL(guide());
}
async function exportReport(){
  const choice=await dialog.showSaveDialog(window,{
    title:t('Диагностика без путей, запросов и текстов книг'),
    defaultPath:path.join(app.getPath('documents'),'Platinum-Diagnostic-'+Date.now()+'.json'),
    filters:[{name:t('Диагностика Platinum'),extensions:['json']}]
  });
  if(choice.canceled||!choice.filePath)return;
  const report=health.report(version,updater.info().version,app.getAppMetrics());
  await require('node:fs/promises').writeFile(choice.filePath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
}
let checkingInstallation=false;
async function checkInstallation(){
  if(checkingInstallation)return;
  checkingInstallation=true;
  const prompt=options=>window&&!window.isDestroyed()?dialog.showMessageBox(window,options):dialog.showMessageBox(options);
  try{
    const checks=await inspectInstallation({profile:app.getPath('userData'),assets,bundled:path.join(__dirname,'dist')});
    const info=health.report(version,updater.info().version,[]);
    const result=resultDialog(checks,info,app.getName(),language);
    if((await prompt(result)).response===1){
      await clipboard.writeText(result.message+'\n'+result.detail)
        .catch(()=>prompt({type:'warning',message:t('Не удалось скопировать результат.')}));
    }
  }catch{
    await prompt({type:'warning',message:t('Не удалось завершить проверку.')}).catch(()=>{});
  }finally{checkingInstallation=false;}
}
function menu(){
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac?[{role:'appMenu'}]:[]),
    {label:t('Файл'),submenu:[
      {label:t('Открыть книгу…'),accelerator:'CmdOrCtrl+O',click:()=>command('book')},
      {label:t('Подключить папку словарей…'),accelerator:'CmdOrCtrl+Shift+O',click:()=>command('folder')},
      {label:t('Восемь бесплатных словарей'),click:()=>command('starter')},
      {label:t('Обновить список словарей'),accelerator:'CmdOrCtrl+Shift+R',click:()=>command('refresh')},
      {label:t('Отключить папку…'),click:()=>command('forget')},
      {type:'separator'},{role:mac?'close':'quit',label:mac?t('Закрыть окно'):t('Выйти')}
    ]},
    {label:t('Правка'),submenu:['undo','redo','cut','copy','paste','selectAll'].map((role,i)=>({role,label:t(['Отменить','Повторить','Вырезать','Копировать','Вставить','Выделить всё'][i])}))},
    {label:t('Вид'),submenu:[
      {label:t('Мини-словарь'),accelerator:'CmdOrCtrl+Shift+K',click:quick.open},
      {type:'separator'},{role:'zoomIn',label:t('Крупнее')},{role:'zoomOut',label:t('Мельче')},{role:'resetZoom',label:t('Исходный размер')},{role:'togglefullscreen',label:t('Во весь экран')}]},
    {label:t('Чтение'),submenu:[
      {label:t('Продолжить чтение'),click:()=>command('continueBook')},
      {label:t('Что почитать сегодня?'),click:()=>command('discover')},
      {label:t('Найти везде…'),accelerator:'CmdOrCtrl+Shift+P',click:()=>command('everywhere')},
      {label:t('Стартовый экран…'),click:()=>command('customize')},
      {type:'separator'},
      {label:t('Мои книги'),accelerator:'CmdOrCtrl+Shift+B',click:()=>command('shelves')},
      {label:t('230 текстов с уроками'),click:()=>command('editions')},
      {label:t('Статистика чтения'),click:()=>command('readingStats')},
      {type:'separator'},
      {label:t('Найти во всех книгах…'),accelerator:'CmdOrCtrl+Shift+F',click:()=>command('concordance')},
      {label:t('Прочитать вслух…'),accelerator:'CmdOrCtrl+Shift+L',click:()=>command('voice')}
    ]},
    {label:t('Данные'),submenu:[
      {label:t('Сохранить карточки и оценки в JSON'),click:()=>command('backup')},
      {label:t('Копия с паролем…'),click:()=>command('locked')},
      {label:t('Показать копии карточек'),click:()=>command('backups')},
      {label:t('Перенести данные'),click:()=>command('welcome')},
      {type:'separator'},
      {label:t('Повторы и целостность данных'),click:()=>command('inspect')},
      {label:t('Заметки для Obsidian…'),click:()=>command('obsidian')}
    ]},
    {label:t('Справка'),submenu:[
      {label:t('Знакомство и перенос данных'),click:()=>command('welcome')},
      {label:t('Руководство'),accelerator:'F1',click:helpWindow},
      {label:t('Сохранить отчёт диагностики…'),click:()=>exportReport().catch(()=>report(Error('Выберите новое имя файла отчёта.')))},
      {label:t('Проверить установку…'),click:checkInstallation},
      {label:t('О программе'),click:()=>dialog.showMessageBox({message:'Platinum Dict '+version,detail:t('Интерфейс')+' '+updater.info().version+'\n'+t('Словари и книги открываются на этом устройстве.')})}
    ]}
  ]));
}
function create(){
  listening=false;
  const placement=windowState(app.getPath('userData'),screen);
  const {maximized,...bounds}=placement.state;
  const win=new BrowserWindow({
    title:'Platinum Dict',...bounds,minWidth:760,minHeight:560,show:false,
    backgroundColor:'#1d1b25',icon:path.join(assets,'app-icon-512.png'),
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      webviewTag:false,preload:path.join(__dirname,'preload.cjs')}
  });
  window=win;
  win.once('ready-to-show',()=>{if(maximized)win.maximize();show();});
  win.on('close',()=>placement.save(win));
  win.on('closed',()=>{voice.stop();listening=false;window=null;if(help&&!help.isDestroyed())help.close();});
  const contents=win.webContents;
  contents.on('render-process-gone',(_event,details)=>{
    if(win.isDestroyed()||window!==win||details.reason==='clean-exit')return;
    listening=false;
    voice.stop();
    if(health.retry(details.reason)){
      startup.push({action:'recovered'});
      void win.loadURL(home).catch(()=>health.record('startup'));
    }else{
      void dialog.showMessageBox(win,{type:'warning',message:t('Окно снова остановилось'),
        detail:t('Закройте приложение и запустите его заново. Копии прогресса хранятся в вашем профиле.')});
    }
  });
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
  app.on('open-file',(e,file)=>{e.preventDefault();openPath(file);if(started&&!window)create();});
  app.on('second-instance',(_event,argv,cwd)=>{if(!window&&started)create();fromArgs(argv,cwd);show();});
  app.on('activate',()=>{if(!window&&started)create();else show();});
  app.on('window-all-closed',()=>{if(!mac)app.quit();});
  fromArgs(process.argv,process.cwd());
  app.whenReady().then(async()=>{
    health=require('./runtime/health.cjs').health(app.getPath('userData'));
    if(health.interrupted)startup.push({action:health.safe?'safe':'recovered'});
    app.once('will-quit',()=>health.finish());
    updater=updates(app.getPath('userData'),version,assets);
    assets=await updater.boot();
    const ses=session.defaultSession;
    sessionFiles=library(app.getPath('userData'),()=>{
      if(window&&!window.isDestroyed()&&listening)dispatch({action:'changed'});
    });
    app.once('will-quit',()=>sessionFiles.close());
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
      const supportQR=name==='Platinum-SBP.png'&&item.getMimeType()==='image/png';
      if(!/\.(txt|json|slovar-archive|pdbak|csv|zip|html|tsv|md)$/i.test(name)&&!supportQR){event.preventDefault();return;}
      item.setSaveDialogOptions({title:t('Сохранить копию'),defaultPath:path.join(app.getPath('documents'),name)});
    });
    wireFiles();menu();started=true;create();
  }).catch(error=>{console.error(error);app.quit();});
}
