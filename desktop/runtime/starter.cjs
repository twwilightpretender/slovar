'use strict';
const fs=require('node:fs/promises');
const {createReadStream,createWriteStream}=require('node:fs');
const {pipeline}=require('node:stream/promises');
const {createHash}=require('node:crypto');
const {createInflateRaw}=require('node:zlib');
const path=require('node:path');
const files=require('./starter-list.cjs');
const name='Platinum-Start-8.zip';
const sha='308b9e6624eaea0a3116dd9db215ddd2aed00969e19883912638b611f62ee865';
async function digest(file){
  const hash=createHash('sha256');
  for await(const data of createReadStream(file))hash.update(data);
  return hash.digest('hex');
}
async function validStarter(file){
  return (await fs.stat(file)).size===50719736&&await digest(file)===sha;
}
async function installStarter(profile,assets,choose){
  const root=path.join(profile,'Dictionaries','Platinum-Start');
  // Never update in place. If the user modified files in this folder, keep them.
  const existing=await fs.lstat(root).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(existing){
    if(!existing.isDirectory()||existing.isSymbolicLink())throw Error('Проверьте папку Platinum-Start.');
    return root;
  }
  let zip=path.join(assets,name);
  if(!await fs.stat(zip).catch(()=>null))zip=await choose();
  if(!zip)return;
  if(!await validStarter(zip))
    throw Error('Нужен оригинальный архив Platinum-Start-8.zip. Контрольная сумма не совпала.');
  const parent=path.dirname(root);
  await fs.mkdir(parent,{recursive:true});
  const tmp=await fs.mkdtemp(path.join(parent,'.starter-'));
  try{
    // Use fixed offsets and names from the trusted distribution, never ZIP entry paths.
    for(const [relative,start,length,bytes,expected] of files){
      const target=path.resolve(tmp,relative);
      if(!target.startsWith(tmp+path.sep))throw Error('Invalid pack');
      await fs.mkdir(path.dirname(target),{recursive:true});
      await pipeline(createReadStream(zip,{start,end:start+length-1}),createInflateRaw(),
        createWriteStream(target,{flags:'wx',mode:0o600}));
      if((await fs.stat(target)).size!==bytes||await digest(target)!==expected)throw Error('Повреждён комплект словарей.');
    }
    await fs.rename(tmp,root);
    return root;
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
module.exports={installStarter,validStarter,starterName:name,digest};
