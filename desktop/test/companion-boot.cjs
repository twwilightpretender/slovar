// Dev-only substitute for the OS speech process. Keep preload and IPC intact.
const {app}=require('electron');
const {appendFileSync}=require('node:fs');
const {join}=require('node:path');
const profile=process.env.PLATINUM_TEST_PROFILE;
if(app.isPackaged||process.platform!=='linux'||!profile)throw Error('Use an isolated Linux test profile');
const speech=require('../runtime/speech.cjs');
speech.speaker=()=>{
 let pending;
 function stop(){pending?.('stopped');pending=undefined;}
 return {stop,speak:async req=>{
  stop();
  if(!speech.sanitize(req))return 'invalid';
  appendFileSync(join(profile,'voice.log'),JSON.stringify(req)+'\n');
  if(req.language==='de')return 'voice';
  if(req.language==='fr')return new Promise(resolve=>{pending=resolve;});
  return 'ok';
 }};
};
require('./boot.cjs');
