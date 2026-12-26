// Bundle a separate, portable shell. Never modify desktop/dist or the stable
// profile. Only the standard profile gets an installer.
import {createHash} from 'node:crypto';
import {rolldown} from 'rolldown';
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,cpSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
const room=process.env.VITE_PLATINUM_ROOM==='1';
const profile=room?'Platinum Dict Preview':'Platinum Dict Beta';
const appId=room?'org.platinumdict.desktop.preview':'org.platinumdict.desktop.beta';
const label=room?'0.9.4 preview.1':'0.5.0 beta.2';
const output=resolve(process.argv[2]||'desktop/dist-beta');
if(existsSync(output))throw Error('Choose a new, empty staging directory');
const stage=join(output,'desktop');
mkdirSync(stage,{recursive:true});
const load=p=>read(p,'utf8');
if(!existsSync('sync/qr/node_modules/jsqr/LICENSE'))throw Error('Run npm ci --prefix sync/qr');
for(const part of ['runtime','icons','pack.py','pack_dmg.py','test','help.html','help.en.html','pack-tools']){
  cpSync('desktop/'+part,join(stage,part),{recursive:true,filter:f=>!/[/\\](node_modules|__pycache__)$/.test(f)});
}
for(const part of ['pack.py','test/packages.py']){
  const file=join(stage,part);
  write(file,load(file).replaceAll("'org.platinumdict.desktop'",`'${appId}'`));
}
const pkg=JSON.parse(load('desktop/package.json'));
const baseVersion=pkg.version;
pkg.version=label.split(' ')[0];
write(join(stage,'package.json'),JSON.stringify(pkg,null,2));
const module=await rolldown({input:'sync/session.mjs',platform:'node',external:id=>id.startsWith('node:')});
await module.write({file:join(stage,'runtime/private-beta.cjs'),format:'cjs'});
await module.close();
const main=load('desktop/main.cjs');
const shell=main.replace("app.setName('Platinum Dict');",`app.setName('${profile}');
if(app.isPackaged||(!process.env.PLATINUM_TEST_PROFILE&&!process.env.PLATINUM_NATIVE_TEST)){
  const profile=path.join(app.getPath('appData'),'${profile}');
  require('node:fs').mkdirSync(profile,{recursive:true});
  app.setPath('userData',profile);
  app.setPath('sessionData',app.getPath('userData'));
}`).replace("app.setAppUserModelId('org.platinumdict.desktop')",`app.setAppUserModelId('${appId}')`)
.replace("if(!/\\.(txt|json", "if(name!=='Platinum-Invite.png'&&!/\\.(txt|json")
.replace("title:'Platinum Dict',...bounds",`title:'Platinum Dict · ${label}',...bounds`)
.replace("win.on('closed',()=>{voice.stop();","win.on('closed',()=>{betaManager?.close();voice.stop();")
.replace('function wireFiles(){',`let betaManager;
function wireFiles(){
  const link=betaManager=require('./runtime/private-beta.cjs').session(path.join(app.getPath('userData'),'Sync'),Number(process.env.PLATINUM_BETA_PORT||50431),process.env.PLATINUM_SYNC_ORIGIN||'',{
    async chooseFolder(){
      const result=await dialog.showOpenDialog(window,{title:language==='en'?'Choose a folder for the private server backup':'Папка для резервной копии сервера',properties:['openDirectory','createDirectory']});
      return result.canceled?null:result.filePaths[0];
    },
    async chooseSnapshot(){
      const result=await dialog.showOpenDialog(window,{
        title:language==='en'?'Open a Platinum-Sync backup folder':'Откройте папку с копией Platinum-Sync',
        properties:['openDirectory']});
      return result.canceled?null:result.filePaths[0];
    },
    async confirmRestore({events,devices,sha256,previous}){
      const en=language==='en';
      const detail=[
        (en?'Changes in backup · ':'Изменений в копии · ')+events,
        (en?'Devices in backup · ':'Устройств в копии · ')+devices,
        'SHA-256 · '+sha256,'',
        previous==='healthy'?(en?'The current database will be archived.':'Текущая база останется в архиве.'):
        previous==='damaged'?(en?'The current database is damaged. Its files will be archived.':'Текущая база повреждена. Её файлы останутся в архиве.'):
          (en?'The current database is missing.':'Текущая база не найдена.'),
        en?'Only this owner will retain access. Automatic sync will be turned off. Invite your other devices again.':
          'Доступ останется только у владельца на этом компьютере. Автообмен выключится. Другие устройства нужно пригласить заново.',
        en?'Changes from other devices that were never received and are missing from the backup cannot be recovered here.':
          'Если база потеряна, чужие изменения, которые не попали в копию и не были получены здесь, восстановить из неё нельзя.'
      ].join('\\n');
      const result=await dialog.showMessageBox(window,{type:'warning',detail,
        message:en?'Restore the built-in server?':'Восстановить встроенный сервер?',
        buttons:en?['Cancel','Restore server']:['Отмена','Восстановить сервер'],defaultId:0,cancelId:0,noLink:true});
      return result.response===1;
    },
    async confirmOrigin(endpoint){
      const en=language==='en';
      const result=await dialog.showMessageBox(window,{type:'question',message:en?'Connect to this private server?':'Подключиться к этому частному серверу?',
        detail:endpoint+'\\n\\n'+(en?'Use only an address you trust. This server will receive the invitation code.':'Проверьте адрес. На этот сервер будет отправлен код приглашения.'),
        buttons:en?['Cancel','Connect']:['Отмена','Подключиться'],defaultId:0,cancelId:0});
      return result.response===1;
    }
  });
  ipcMain.handle('platinum:private-beta',async(event,action,data)=>{
    allowed(event);
    try{return {value:await link.call(action,data)};}
    catch{return {error:true};}
  });
  app.once('will-quit',()=>link.close());`);
if(!shell.includes('betaManager?.close()')||!shell.includes('Platinum-Invite.png')||!shell.includes('private-beta.cjs')||!shell.includes("app.setPath('sessionData'"))throw Error('Beta entry point changed');
write(join(stage,'main.cjs'),shell);
write(join(stage,'preload.cjs'),load('desktop/preload.cjs')+`
contextBridge.exposeInMainWorld('platinumBeta',{call:(action,data)=>ipcRenderer.invoke('platinum:private-beta',action,data)});
`);
const dist=join(stage,'dist');
execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--mode','desktop','--outDir',dist],{
 stdio:'inherit',env:{...process.env,VITE_PLATINUM_BETA:'1',VITE_PLATINUM_NEXT:room||process.env.VITE_PLATINUM_NEXT==='1'?'1':'0'}
});
const qr=load('sync/qr/node_modules/jsqr/LICENSE')+'\n\nQR Code Generator for JavaScript · MIT · Copyright (c) 2009 Kazuhiko Arase\n'+load('desktop/beta/MIT.txt');
write(join(dist,'licenses/beta-qr.txt'),qr);
write(join(dist,'BETA.txt'),'Platinum '+label+' · isolated beta based on Desktop '+baseVersion+'. QR Code Generator 2.0.4 + jsQR 1.4.0. See licenses/beta-qr.txt.\n');
const manifest=join(dist,'licenses/inventory.json');
const inventory=JSON.parse(load(manifest));
inventory.version=pkg.version;
for(const file of ['licenses/beta-qr.txt','BETA.txt']){
  inventory.files[file]=createHash('sha256').update(read(join(dist,file))).digest('hex');
}
const lock='sync/qr/package-lock.json';
for(const [path,item] of Object.entries(JSON.parse(load(lock)).packages)){
  if(path)inventory.lockEntries.push({lock,path,version:item.version,license:item.license,integrity:item.integrity,dev:false,optional:false});
}
write(manifest,JSON.stringify(inventory,null,2)+'\n');
console.log('Prepared',stage);
