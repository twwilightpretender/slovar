'use strict';
// Self-contained smoke test on Windows, macOS and Linux/Xvfb. No personal
// profile, external dictionaries, CDP endpoint or developer signing keys.
const fs=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const env='PLATINUM_NATIVE_TEST';
if(!process.versions.electron){
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'platinum-native-'));
  try{
    const child=require('node:child_process').spawnSync(require('electron'),[__filename],{
      env:{...process.env,[env]:dir},stdio:'inherit',timeout:110000
    });
    if(child.error)throw child.error;
    assert.equal(child.status,0);
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
}else{
  const {app,dialog,Menu,BrowserWindow,clipboard}=require('electron');
  const dir=process.env[env];
  if(!dir||app.isPackaged)throw Error('Use node desktop/test/native.cjs');
  const folder=join(dir,'Été');
  fs.mkdirSync(folder);
  fs.writeFileSync(join(folder,'ok.gls'),'### Glossary title: Local\n### Glossary section:\n\nplatinaaa\nLocal entry\n\n');
  for(const name of ['bad-idx','bad-body']){
    fs.writeFileSync(join(folder,name+'.ifo'),"StarDict's dict ifo file\nversion=2.4.2\nwordcount=1\nbookname="+name+'\n');
    fs.writeFileSync(join(folder,name+'.idx'),name==='bad-idx'?Buffer.from('bad'):Buffer.from([97,0,0,0,0,1,0,0,0,9]));
    fs.writeFileSync(join(folder,name+'.dict'),'X');
  }
  const book=join(dir,'Глава.txt'),report=join(dir,'report.json');
  fs.writeFileSync(book,'A book with a secret word.');
  let selected=book,opening;
  app.setPath('userData',dir);
  app.commandLine.appendSwitch('disable-gpu');
  dialog.showOpenDialog=async(_win,o)=>{
    opening=o;
    if(o.title==='Open book')return {canceled:true,filePaths:[]};
    return {canceled:false,filePaths:[o.properties.includes('openDirectory')?folder:selected]};
  };
  dialog.showSaveDialog=async()=>({canceled:false,filePath:report});
  let result,copyResult=false,copied;
  clipboard.writeText=async text=>{copied=text;};
  dialog.showMessageBox=async(_win,o)=>{
    console.log('Dialog',o.message);
    if(['Copy result','Скопировать результат'].includes(o.buttons?.[1])){
      result=o;
      return {response:copyResult?1:0};
    }
    return {response:0};
  };
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  async function check(win){
    const run=js=>win.webContents.executeJavaScript(js,true);
    const wait=async js=>{
      for(let i=0;i<240;i++){if(await run('!!('+js+')'))return;await delay(80);}
      throw Error('Timed out waiting for '+js);
    };
    const command=(group,index)=>Menu.getApplicationMenu().items.find(i=>i.label===group).submenu.items[index].click();
    const menu=title=>Menu.getApplicationMenu().items.find(item=>item.label===title);
    async function checkInstallation(en){
      result=copied=undefined;
      copyResult=en;
      const item=menu(en?'Help':'Справка').submenu.items.find(item=>item.label===(en?'Check installation…':'Проверить установку…'));
      assert.ok(item);
      item.click();
      for(let i=0;i<150&&!result;i++)await delay(60);
      assert.ok(result,'Missing installation check dialog');
      assert.match(result.detail,en?/Profile read and write access — OK/:/Запись и чтение в папке профиля — OK/);
      assert.match(result.detail,en?/PDF and OCR components — OK/:/Модули PDF и распознавания текста — OK/);
      assert.match(result.detail,en?/App and help files — OK/:/Приложение и справка — OK/);
      assert.doesNotMatch(result.detail,/Check installation files|Проверьте файлы установки|Глава|secret|bad-idx|platinaaa/);
      assert.equal(result.detail.includes(dir),false);
      assert.equal(copied,en?result.message+'\n'+result.detail:undefined);
      assert.ok(!fs.readdirSync(dir).some(f=>f.startsWith('.platinum-check-')));
      console.log('PASS offline installation check',en?'EN copy':'RU close');
    }
    async function switchLanguage(target){
      await wait('document.querySelector("#desktop-welcome[open] #desktop-language")');
      const loaded=new Promise(r=>win.webContents.once('did-finish-load',r));
      await run('document.querySelector("#desktop-language").click()');
      await loaded;
      await wait('document.querySelector("#desktop-welcome[open] #desktop-language")');
      assert.equal(await run('document.documentElement.lang'),target);
      assert.equal(await run('localStorage.getItem("pd-lang")'),target);
      assert.ok(menu(target==='en'?'File':'Файл'));
    }
    await switchLanguage('en');
    await checkInstallation(true);
    for(const name of ['File','Edit','View','Reading','Data','Help']){
      assert.ok(menu(name),name);
      for(const entry of menu(name).submenu.items)assert.doesNotMatch(entry.label||'',/[а-яё]/i);
    }
    assert.equal(await run('document.getElementById("desktop-heading").textContent'),'Where to start?');
    assert.equal(await run('document.getElementById("desktop-update-check").textContent'),'Check');
    await run('document.getElementById("desktop-transfer").click()');
    assert.equal(await run('document.getElementById("desktop-heading").textContent'),'Import from the website');
    await run('document.getElementById("desktop-back").click()');
    await run('window.platinumDesktop.openBook()');
    assert.equal(opening.title,'Open book');
    assert.equal(opening.filters[0].name,'Books');
    const opened=new Promise(r=>app.once('browser-window-created',(_,win)=>{
      win.webContents.once('did-finish-load',()=>r(win));
    }));
    command('Help',1);
    const help=await opened;
    assert.ok(BrowserWindow.getAllWindows().includes(help));
    assert.match(help.webContents.getURL(),/help\.en\.html$/);
    assert.equal(await help.webContents.executeJavaScript('document.documentElement.lang'),'en');
    assert.equal(await help.webContents.executeJavaScript('document.querySelectorAll("nav a").length'),8);
    help.close();
    // Switch back through the regular launcher after initial setup.
    await run('document.getElementById("desktop-skip").click()');
    await run(`document.querySelector('#pd-launcher [aria-label="EN / RU"]').click()`);
    const loadedAgain=new Promise(r=>win.webContents.once('did-finish-load',r));
    await run(`document.querySelector('#pd-launcher [aria-label="Применить язык"]').click()`);
    await loadedAgain;
    await wait('document.querySelector("#pd-launcher[open]")');
    assert.equal(await run('localStorage.getItem("pd-lang")'),'ru');
    assert.ok(menu('Файл'));
    await checkInstallation(false);
    if(process.env.PLATINUM_NATIVE_ROOM_TEST==='1'){
      await wait('document.querySelector("#pd-launcher[open] #pd-studio-open")');
      await run('document.querySelector("#pd-studio-open").click()');
      await wait('document.querySelector("#pd-studio[open]")');
      assert.equal(await run('document.querySelectorAll("#pd-studio [data-option=coat]").length'),6);
      await run('document.querySelector("#pd-studio [data-value=calico]").click()');
      assert.equal(await run('document.querySelector("#pd-launcher .pd-desk").dataset.coat'),'ginger');
      await run('document.querySelector("#pd-studio .std-apply").click()');
      await wait('!document.querySelector("#pd-studio")');
      assert.equal(await run('document.querySelector("#pd-launcher .pd-desk").dataset.coat'),'calico');
      await run('document.querySelector("#pd-launcher .pd-study-shelf").click()');
      await wait('document.querySelector("#pd-studio[open] .pd-desk[data-coat=calico]")');
      await run('document.querySelector("#pd-studio .std-close").click()');
      await wait('!document.querySelector("#pd-studio")');
      console.log('PASS room preview, saved coat and bookshelf');
      await run('document.querySelector("#pd-tutor-open").click()');
      await wait('document.querySelector("#pd-tutor[open] #tutor-start")');
      await run('document.querySelector("#tutor-start").click()');
      await wait('document.querySelector("#tutor-choices #tutor-skip")');
      await run('document.querySelector("#tutor-skip").click()');
      await wait('document.querySelector("#tutor-next")');
      assert.equal(await run('JSON.parse(localStorage.getItem("pd-tutor-v1")).misses.length'),1);
      await run('document.querySelector("#pd-tutor .tt-close").click()');
      await wait('!document.querySelector("#pd-tutor")');
      console.log('PASS offline tutor, sample lesson and saved mistake');
    }
    command('Справка',0);
    await wait('document.querySelector("#desktop-welcome[open]")');
    console.log('PASS English first launch, menus, transfer, chooser, local help and Russian launcher switch');
    await run('document.querySelector("#desktop-folder").click()');
    await wait('window.__dbg?.state.ready && __dbg.state.status.length===3');
    assert.equal(await run('__dbg.state.status.filter(s=>s.s==="error").length'),2);
    assert.equal(await run('__dbg.state.status.filter(s=>s.s==="ready").length'),1);
    console.log('PASS isolated two broken dictionaries');
    if(process.env.PLATINUM_NATIVE_VOICE_TEST==='1'){
      const spoken=await run('window.platinumDesktop.speak({text:"Book.",language:"en",rate:0})');
      assert.equal(spoken,'ok');
      console.log('PASS local English speech engine');
    }
    command('Файл',0);
    await wait('localStorage.getItem("reader-library-v1")?.includes("Глава")');
    const before=await run('localStorage.getItem("reader-library-v1")');
    for(const extension of ['pdf','epub','txt']){
      selected=join(dir,'invalid.'+extension);
      fs.writeFileSync(selected,Buffer.from([255,0,1,2,255]));
      await run('document.querySelector("#reader-error").hidden=true');
      command('Файл',0);
      await wait('!document.querySelector("#reader-error").hidden');
      assert.equal(await run('localStorage.getItem("reader-library-v1")'),before);
    }
    console.log('PASS broken PDF, EPUB and TXT preserved the library');
    // No OS crash-report dialogue on hosted runners. The renderer kill is
    // exercised locally with PLATINUM_CRASH_TEST=1 under Xvfb.
    if(process.env.PLATINUM_CRASH_TEST==='1'){
      const loaded=new Promise(r=>win.webContents.once('did-finish-load',r));
      win.webContents.forcefullyCrashRenderer();
      await loaded;
      await wait('document.getElementById("desktop-recovery")');
      assert.equal(await run('localStorage.getItem("reader-library-v1")'),before);
      await wait('window.__dbg?.state.ready');
      console.log('PASS restarted renderer and reopened saved library');
    }
    // A real native file dialog is stubbed. All reads and writes remain
    // inside this runner's disposable profile.
    const snapshot=JSON.stringify({format:'platinum-study',version:1,createdAt:Date.now(),cards:[{id:'runner',reviews:1}]});
    assert.ok(await run('window.platinumDesktop.backup('+JSON.stringify(snapshot)+')'));
    const backup=await run('window.platinumDesktop.checkBackups()');
    assert.equal(backup.valid,1);
    assert.equal(backup.invalid,0);
    const copies=join(dir,'Study Backups');
    assert.equal(fs.readFileSync(join(copies,fs.readdirSync(copies)[0]),'utf8'),snapshot);
    console.log('PASS native backup verified on disk',process.platform,process.arch);
    command('Справка',2);
    for(let i=0;i<50&&!fs.existsSync(report);i++)await delay(100);
    await delay(120);
    const data=JSON.parse(fs.readFileSync(report,'utf8'));
    assert.ok(data.events.book>=3 && data.events.dictionary>=2);
    assert.doesNotMatch(JSON.stringify(data),/Глава|secret|bad-idx|invalid\.pdf|platinaaa/);
    if(process.env.PLATINUM_CRASH_TEST==='1')assert.equal(data.events.renderer,1);
    console.log('PASS private diagnostic report',process.platform,process.arch);
  }
  app.once('browser-window-created',(_,win)=>{
    win.webContents.once('did-finish-load',()=>check(win).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1);}));
  });
  setTimeout(()=>app.exit(2),90000).unref();
  require('../main.cjs');
}
