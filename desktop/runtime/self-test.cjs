'use strict';
// Run only from the native Help menu. Never enumerate a user's profile, open
// their dictionaries or invoke the update client.
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {join}=require('node:path');
const {starterName,validStarter,digest}=require('./starter.cjs');
const {label}=require('./locale.cjs');

async function writable(profile){
  const file=join(profile,'.platinum-check-'+randomUUID());
  // Only unlink a file we created, even if open() failed with EEXIST.
  const handle=await fs.open(file,'wx+',0o600);
  try{
    const sample=Buffer.from('Platinum Dict');
    await handle.writeFile(sample);
    await handle.sync();
    const {buffer}=await handle.read(Buffer.alloc(sample.length),0,sample.length,0);
    return sample.equals(buffer);
  }finally{
    try{await handle.close();}finally{await fs.unlink(file);}
  }
}

async function freeSpace(profile,statfs=fs.statfs){
  try{
    const {bavail,bsize}=await statfs(profile,{bigint:true});
    if(bsize>0n&&bavail>=0n)return bavail*bsize>=500n*1024n*1024n?'ok':'low';
  }catch{}
  return 'unknown';
}

// Read only known local files. Reject links and empty files, including links
// in the subdirectories. Only literal paths and allowlisted chunk names pass.
async function resource(base,name,text=false){
  const parts=name.split('/');
  const leaf=parts.pop();
  for(const part of parts){
    base=join(base,part);
    if(!(await fs.lstat(base)).isDirectory())throw Error('Missing directory');
  }
  const file=join(base,leaf);
  const info=await fs.lstat(file);
  if(!info.isFile()||!info.size||info.size>(text?1:96)*1024*1024)throw Error('Invalid resource');
  if(text)return fs.readFile(file,'utf8');
  const handle=await fs.open(file,'r');
  try{
    if(!(await handle.read(Buffer.alloc(1))).bytesRead)throw Error('Empty resource');
  }finally{await handle.close();}
}

const chunk=/^assets\/[\w.-]+\.(?:m?js|css|wasm)$/;
const worker=/^assets\/(?:pdf\.worker\.min-[\w-]+\.mjs|reader-ocr\.worker-[\w-]+\.js)$/;
async function intact(base,name,files){
  if(!Object.hasOwn(files,name))return false;
  await resource(base,name);
  return await digest(join(base,name))===files[name];
}
async function shell(assets,bundled){
  await resource(bundled,'quick.html');
  const {files}=JSON.parse(await resource(assets,'licenses/inventory.json',true));
  for(const name of ['index.html','help.html','help.en.html','app-icon-512.png']){
    if(!await intact(assets,name,files))return false;
  }
  const html=await resource(assets,'index.html',true);
  const refs=[...html.matchAll(/(?:src|href)="\.\/assets\/([\w-]+\.(?:js|css))"/g)].map(m=>m[1]);
  if(!['js','css'].every(ext=>refs.some(name=>name.startsWith('index-')&&name.endsWith('.'+ext))))return false;
  if(!refs.every(name=>Object.hasOwn(files,'assets/'+name)))return false;
  for(const name of Object.keys(files)){
    if(chunk.test(name)&&!worker.test(name)&&!await intact(assets,name,files))return false;
  }
  return true;
}

async function reader(assets){
  const {files}=JSON.parse(await resource(assets,'licenses/inventory.json',true));
  if(!await intact(assets,'assets/pdf-support/wasm/openjpeg.wasm',files))return false;
  const workers=Object.keys(files).filter(name=>worker.test(name));
  for(const prefix of ['assets/pdf.','assets/reader-ocr.']){
    const matches=workers.filter(name=>name.startsWith(prefix));
    if(matches.length!==1||!await intact(assets,matches[0],files))return false;
  }
  for(const name of ['worker.min.js','tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-relaxedsimd-lstm.wasm.js','eng.traineddata.gz','rus.traineddata.gz','fra.traineddata.gz','deu.traineddata.gz']){
    if(!await intact(assets,'assets/ocr/'+name,files))return false;
  }
  return true;
}

async function starter(bundled){
  const inventory=JSON.parse(await resource(bundled,'licenses/inventory.json',true));
  const file=join(bundled,starterName);
  const info=await fs.lstat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
  if(!info&&inventory.dictionaries===0&&!Object.hasOwn(inventory.files,starterName))return 'optional';
  return info?.isFile()&&await validStarter(file)?'ok':'bad';
}

async function inspectInstallation({profile,assets,bundled}){
  const [write,space,app,readerFiles,archive]=await Promise.all([
    writable(profile).catch(()=>false),freeSpace(profile),shell(assets,bundled).catch(()=>false),
    reader(assets).catch(()=>false),starter(bundled).catch(()=>'bad')
  ]);
  return {write,space,app,readerFiles,archive};
}

function resultDialog({write,space,app,readerFiles,archive},{version,client,platform,arch},name,language){
  const t=text=>label(text,language);
  const ok=write&&space==='ok'&&app&&readerFiles&&['ok','optional'].includes(archive);
  const product=['Platinum Dict Preview','Platinum Dict Beta'].includes(name)?name:'Platinum Dict';
  const release=value=>typeof value==='string'&&/^\d+\.\d+\.\d+(?:-rc\.[1-9]\d{0,2})?$/.test(value)?value:'?';
  const system=platform==='darwin'?'macOS':platform==='win32'?'Windows':platform==='linux'?'Linux':'?';
  const cpu=['x64','arm64','ia32'].includes(arch)?arch:'?';
  const component=(text,pass)=>t(text)+' — '+(pass?'OK':t('Проверьте файлы установки'));
  const detail=[
    product+' '+release(version)+(version===client?'':' / UI '+release(client))+' · '+system+' '+cpu,
    t('Запись и чтение в папке профиля')+' — '+(write?'OK':t('Проверьте права на запись и свободное место')),
    t(space==='ok'?'На диске профиля свободно не менее 500 МиБ':space==='low'?
      'Менее 500 МиБ. Перед импортом освободите место':'Не удалось узнать свободное место'),
    component('Приложение и справка',app),
    component('Модули PDF и распознавания текста',readerFiles),
    archive==='optional'?t('Стартовые словари')+' — '+t('Архив не входит в эту сборку'):
      component('Стартовые словари',archive==='ok')
  ].join('\n');
  return {type:ok?'info':'warning',message:t(ok?'Проверка пройдена':'Проверьте результаты'),detail,
    buttons:[t('Закрыть'),t('Скопировать результат')],defaultId:0,cancelId:0,noLink:true};
}

module.exports={inspectInstallation,freeSpace,resultDialog};
