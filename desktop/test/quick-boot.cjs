// Dedicated test entry. Xvfb has no Windows/macOS pasteboard sequence API,
// so use test signals for that one counter. Electron still reads a real
// selection and clipboard under an isolated test display.
const {app,clipboard,Menu}=require('electron');
const {join}=require('node:path');
const fs=require('node:fs');
const native=require('../runtime/quick-native.cjs');
const profile=process.env.PLATINUM_TEST_PROFILE;
if(app.isPackaged||process.platform!=='linux'||!profile)throw Error('Use an isolated Linux test profile');
let changed;
native.supportsCounter=true;
native.changes=callback=>{
  changed=callback;
  return ()=>{changed=undefined;};
};
process.on('SIGWINCH',async()=>{
  await clipboard.writeText('book');
  await changed?.();
});
require('./boot.cjs');
app.once('browser-window-created',(_,win)=>{
  win.once('closed',()=>{
    const view=Menu.getApplicationMenu().items.find(i=>i.label==='Вид');
    view.submenu.items[0].click();
    fs.writeFileSync(join(profile,'safe-close'),'OK');
  });
});
