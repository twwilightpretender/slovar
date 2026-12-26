'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const pattern=/^Platinum-study-(\d{4}-\d\d-\d\d)-(\d{13})-([a-f0-9]{12})\.json$/;
const limit=16*1024*1024;
function timestamp(name){
  const [,day,value]=pattern.exec(name);
  const time=Number(value);
  return new Date(time).toISOString().slice(0,10)===day?time:null;
}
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
      if(timestamp(name)===null)return false;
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
  async function newestValid(files){
    for(const name of files)if(await intact(name))return name;
  }
  async function latest(){
    const name=await newestValid(await list());
    return name?timestamp(name):null;
  }
  async function save(json){
    const hash=fingerprint(json);
    if(!hash)return;
    const previous=await list();
    // A newer damaged file must neither suppress a repair nor hide a duplicate
    // of the latest good state: rotating that duplicate could evict its predecessor.
    const newest=await newestValid(previous);
    if(newest?.endsWith('-'+hash+'.json'))return;
    // Rotation is ordered by filename. Never let a clock correction or
    // equal timestamps evict the new save or overwrite a damaged snapshot.
    let time=Math.max(Date.now(),newest?timestamp(newest)+1:0);
    const filename=()=>`Platinum-study-${new Date(time).toISOString().slice(0,10)}-${time}-${hash}.json`;
    while(previous.includes(filename()))time++;
    const name=filename();
    if(!pattern.test(name))throw Error('Некорректная дата копии.');
    const temp=path.join(dir,'.'+randomUUID()+'.tmp');
    const target=path.join(dir,name);
    try{
      await fs.writeFile(temp,json,{flag:'wx',mode:0o600,flush:true});
      if(fingerprint(await fs.readFile(temp,'utf8'))!==hash)throw Error('Не удалось проверить копию.');
      await fs.rename(temp,target);
    }finally{await fs.unlink(temp).catch(()=>{});}
    const {valid}=await scan();
    if(valid[0]!==name)throw Error('Не удалось проверить сохранённую копию.');
    const days=new Set();
    for(const [i,name] of valid.entries()){
      const day=pattern.exec(name)[1];
      if(i<2 || (!days.has(day)&&days.size<7))days.add(day);
      else await fs.unlink(path.join(dir,name));
    }
  }
  return {dir,latest,inspect:()=>serial.then(inspect),
    save(json){const next=serial.then(()=>save(json));serial=next.catch(()=>{});return next;}};
}
module.exports={backups};
