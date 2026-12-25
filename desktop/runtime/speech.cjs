'use strict';
// Use installed voices only. The utterance is sent on stdin to a fixed
// program, never through the shell, a file or the clipboard.
const {spawn}=require('node:child_process');
const path=require('node:path');
const langs=new Set(['en','ru','fr','de','it','es','pt','el','nl','pl']);
const windows=String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object System.Text.UTF8Encoding($false)
$req=[Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $v=$s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $req.language } | Select-Object -First 1
  if (!$v) { exit 3 }
  $s.SelectVoice($v.VoiceInfo.Name)
  $s.Rate=[int]$req.rate
  $s.Speak([string]$req.text)
} finally { $s.Dispose() }
`;
function sanitize(request){
  if(!request||typeof request.text!=='string'||request.text.length>2000||
    !langs.has(request.language)||!Number.isInteger(request.rate)||Math.abs(request.rate)>3)return null;
  const text=request.text.replace(/[\u0000-\u001f\u007f]+/gu,' ').replace(/\[\[/g,' ').replace(/\]\]/g,' ').trim();
  return /[\p{L}\p{N}]/u.test(text)?{text,language:request.language,rate:request.rate}:null;
}
function macVoice(list,language){
  for(const line of list.split(/\r?\n/)){
    const row=/^(.+?)\s+([a-z]{2})[_-][A-Z]{2,3}\s+#/.exec(line);
    if(row&&row[2]===language&&!row[1].startsWith('-'))return row[1].trim();
  }
}
function speaker(platform=process.platform,start=spawn){
  let active,sequence=0;
  function stop(){
    ++sequence;
    active?.kill();active=undefined;
  }
  function launch(exe,args,input,listing=false){
    return new Promise(resolve=>{
      let child;
      try{child=start(exe,args,{windowsHide:true,stdio:['pipe',listing?'pipe':'ignore','ignore']});}
      catch{return resolve({status:'unavailable'});}
      active=child;
      let output='';
      const timer=setTimeout(()=>child.kill(),listing?6000:240000);
      const finish=code=>{
        clearTimeout(timer);
        if(active===child)active=undefined;
        resolve({status:code===0?'ok':code===3?'voice':'unavailable',output});
      };
      child.once('error',()=>finish(-1));child.once('close',finish);
      if(listing)child.stdout.on('data',data=>{if(output.length<128000)output+=data;});
      child.stdin.on('error',()=>{});
      child.stdin.end(input,'utf8');
    });
  }
  async function speak(value){
    const req=sanitize(value);
    if(!req)return 'invalid';
    stop();
    const id=sequence;
    let result;
    if(platform==='win32'){
      const ps=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
      result=await launch(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',windows],JSON.stringify(req));
    }else if(platform==='darwin'){
      const list=await launch('/usr/bin/say',['-v','?'],'',true);
      if(id!==sequence)return 'stopped';
      if(list.status!=='ok')return 'unavailable';
      const voice=macVoice(list.output,req.language);
      if(!voice)return 'voice';
      result=await launch('/usr/bin/say',['-v',voice,'-r',String(170+req.rate*22)],req.text+'\n');
    }else return 'unavailable';
    return sequence===id?result.status:'stopped';
  }
  return {speak,stop};
}
module.exports={speaker,macVoice,sanitize};
