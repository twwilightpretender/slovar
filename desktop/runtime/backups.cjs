'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const pattern=/^Platinum-study-(\d{4}-\d\d-\d\d)-(\d{13})-([a-f0-9]{12})\.json$/;
const limit=16*1024*1024;
function fingerprint(json){
  if(typeof json!=='string'||Buffer.byteLength(json)>limit)throw Error('Слишком большая копия.');
  const data=JSON.parse(json);
  if(data?.format!=='platinum-study'||data.version!==1||!Array.isArray(data.cards))throw Error('Неверная копия.');
  if(!data.cards.length)return;
  return createHash('sha256').update(JSON.stringify(data.cards)).digest('hex').slice(0,12);
}
function backups(profile){
  const dir=path.join(profile,'Study Backups');
  let serial=Promise.resolve();
  async function list(){
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    if(!(await fs.lstat(dir)).isDirectory())throw Error('Недоступная папка копий.');
    return (await fs.readdir(dir)).filter(n=>pattern.test(n)).sort().reverse();
  }
  async function intact(name){
    try{
      const filename=path.join(dir,name),stat=await fs.lstat(filename);
      if(!stat.isFile()||stat.size>limit)return false;
      return fingerprint(await fs.readFile(filename,'utf8'))===pattern.exec(name)[3];
    }catch{return false;}
  }
  async function scan(){
    const valid=[],invalid=[];
    for(const file of await list())(await intact(file)?valid:invalid).push(file);
    return {valid,invalid};
  }
  async function inspect(){
    const {valid,invalid}=await scan();
    return {valid:valid.length,invalid:invalid.length,latest:valid.length?Number(pattern.exec(valid[0])[2]):null};
  }
  async function latest(){
    for(const file of await list())if(await intact(file))return Number(pattern.exec(file)[2]);
    return null;
  }
  async function save(json){
    const hash=fingerprint(json);
    if(!hash)return;
    const previous=await list();
    // A filename alone is not proof of a good snapshot. Keep damaged files
    // for investigation, without suppressing a replacement or rotating a good one.
    if(previous[0]?.endsWith('-'+hash+'.json')&&await intact(previous[0]))return;
    const now=new Date();
    const temp=path.join(dir,'.'+randomUUID()+'.tmp');
    const target=path.join(dir,'Platinum-study-'+now.toISOString().slice(0,10)+'-'+now.getTime()+'-'+hash+'.json');
    try{
      await fs.writeFile(temp,json,{flag:'wx',mode:0o600,flush:true});
      if(fingerprint(await fs.readFile(temp,'utf8'))!==hash)throw Error('Не удалось проверить копию.');
      await fs.rename(temp,target);
    }finally{await fs.unlink(temp).catch(()=>{});}
    const days=new Set();
    for(const [i,name] of (await scan()).valid.entries()){
      const day=pattern.exec(name)[1];
      if(i<2 || (!days.has(day)&&days.size<7))days.add(day);
      else await fs.unlink(path.join(dir,name));
    }
  }
  return {dir,latest,inspect:()=>serial.then(inspect),
    save(json){const next=serial.then(()=>save(json));serial=next.catch(()=>{});return next;}};
}
module.exports={backups};
