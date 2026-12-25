'use strict';
const {execFile,spawn}=require('node:child_process');
const {join}=require('node:path');
const {createHash}=require('node:crypto');

// Each program is fixed. User text is never interpolated into a command or a
// file. Reading a selection is an on-demand accessibility query, not a
// simulated copy. A password field, missing permission or missing selection
// must never fall back to looking up the previous clipboard contents.
const selectedWindows=`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$element = [System.Windows.Automation.AutomationElement]::FocusedElement
if ($null -eq $element -or $element.Current.IsPassword) { exit 0 }
$pattern = $null
if (!$element.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) { exit 0 }
$ranges = $pattern.GetSelection()
if ($ranges.Count -eq 1) {
  $text = $ranges[0].GetText(81)
  if ($text.Length -le 80) { [Console]::Out.Write($text) }
}
`;
const selectedMac=`
ObjC.import('ApplicationServices')
function attribute(element,key) {
  const output=Ref()
  if ($.AXUIElementCopyAttributeValue(element,$(key),output)!==0) return null
  return output[0]
}
function run() {
  const focused=attribute($.AXUIElementCreateSystemWide(),'AXFocusedUIElement')
  if (!focused) return ''
  const subrole=attribute(focused,'AXSubrole')
  if (subrole&&ObjC.unwrap(subrole)==='AXSecureTextField') return ''
  const text=attribute(focused,'AXSelectedText')
  if (!text||text.length>80) return ''
  return ObjC.unwrap(text)
}
`;

// The child only checks the native pasteboard sequence. It never requests
// clipboard contents or installs a keyboard hook. Stop even on parent crash.
const counterWindows=`
$ErrorActionPreference = 'Stop'
$owner = Get-Process -Id __PID__
Add-Type -Namespace Platinum -Name Pasteboard -MemberDefinition '
[System.Runtime.InteropServices.DllImport("user32.dll")]
public static extern uint GetClipboardSequenceNumber();'
$previous = [Platinum.Pasteboard]::GetClipboardSequenceNumber()
[Console]::Out.WriteLine('ready')
while (!$owner.HasExited) {
  Start-Sleep -Milliseconds 75
  $current = [Platinum.Pasteboard]::GetClipboardSequenceNumber()
  if ($current -ne $previous) {
    $previous = $current
    [Console]::Out.WriteLine('changed')
  }
}
`;
const counterMac=String.raw`
ObjC.import('AppKit')
ObjC.bindFunction('getppid',['int',[]])
const output=$.NSFileHandle.fileHandleWithStandardOutput
const ready=$('ready\n').dataUsingEncoding($.NSUTF8StringEncoding)
const changed=$('changed\n').dataUsingEncoding($.NSUTF8StringEncoding)
const board=$.NSPasteboard.generalPasteboard
let previous=board.changeCount
output.writeData(ready)
while ($.getppid()===__PID__) {
  delay(0.075)
  const current=board.changeCount
  if (current!==previous) {
    previous=current
    output.writeData(changed)
  }
}
`;
const supportsCounter=['darwin','win32'].includes(process.platform);
function program(purpose,platform=process.platform){
  const counter=purpose==='counter';
  if(platform==='darwin')return ['/usr/bin/osascript',['-l','JavaScript','-e',
    (counter?counterMac:selectedMac).replace('__PID__',String(process.pid))]];
  const shell=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  return [shell,['-NoLogo','-NoProfile','-NonInteractive','-Command',
    (counter?counterWindows:selectedWindows).replace('__PID__',String(process.pid))]];
}
function shortPhrase(raw){
  if(typeof raw!=='string'||raw.length>80)return '';
  const text=raw.trim().normalize('NFC');
  return /^\p{L}[\p{L}\p{M}'’ʼ\p{Pd}]*(?:[ \u00a0]+\p{L}[\p{L}\p{M}'’ʼ\p{Pd}]*){0,5}$/u.test(text)?
    text.replace(/[ \u00a0]+/g,' '):'';
}
function selection(clipboard){
  if(process.platform==='linux')return clipboard.selection.readText().then(shortPhrase);
  if(!supportsCounter)return Promise.resolve('');
  const [file,args]=program('selection');
  return new Promise(resolve=>{
    execFile(file,args,{timeout:3500,maxBuffer:640,windowsHide:true,encoding:'utf8'},(error,out)=>{
      resolve(error?'':shortPhrase(out.trimEnd()));
    });
  });
}
function changes(onChange,onFail){
  if(!supportsCounter)throw Error('Unsupported clipboard');
  const [file,args]=program('counter');
  const child=spawn(file,args,{windowsHide:true,stdio:['ignore','pipe','ignore']});
  let ready=false,stopped=false,pending='';
  const timer=setTimeout(()=>fail(),6500);
  function stop(){
    if(stopped)return;
    stopped=true;
    clearTimeout(timer);
    if(child.exitCode===null&&!child.killed)child.kill();
  }
  function fail(){if(!stopped){stop();onFail();}}
  child.once('error',fail);
  child.once('close',fail);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data',data=>{
    if(stopped)return;
    const lines=(pending+data).split(/\r?\n/);
    pending=lines.pop();
    for(const line of lines){
      if(line==='ready'){clearTimeout(timer);ready=true;}
      else if(line==='changed'&&ready)onChange();
    }
  });
  return stop;
}
async function clipboardPhrase(clipboard,platform){
  // Respect commonly used markers for protected and transient data.
  const exclusions=platform==='darwin'?
    ['org.nspasteboard.ConcealedType','org.nspasteboard.TransientType','org.nspasteboard.AutoGeneratedType',
     'com.agilebits.onepassword','com.apple.is-remote-clipboard']:
    ['ExcludeClipboardContentFromMonitorProcessing','CanIncludeInClipboardHistory','Clipboard Viewer Ignore'];
  if(!(await clipboard.has('text/plain')))return '';
  for(const name of exclusions){
    if(await clipboard.has('electron application/osclipboard;format="'+name+'"'))return '';
  }
  return shortPhrase(await clipboard.readText());
}

// A first copy only arms a one-second match. Discard its temporary digest on
// timeout, any unrelated change or stop. Overlapping async reads are stale.
function doubleCopy({read,lookup,now=()=>performance.now()}){
  let pending,timer,serial=0,stopped=false;
  function clear(){clearTimeout(timer);pending=undefined;}
  async function change(){
    if(stopped)return;
    const token=++serial,at=now();
    const text=shortPhrase(await read().catch(()=>null));
    if(stopped||serial!==token)return;
    if(!text||now()-at>1000){clear();return;}
    const digest=createHash('sha256').update(text).digest('hex');
    const age=at-(pending?.at??0);
    if(pending&&pending.digest===digest&&age<=1000){
      if(age<105)return;
      clear();
      lookup(text);
      return;
    }
    clear();
    pending={at,digest};
    timer=setTimeout(clear,1000);
  }
  return {change,stop(){stopped=true;clear();}};
}
module.exports={program,shortPhrase,selection,supportsCounter,changes,clipboardPhrase,doubleCopy};
