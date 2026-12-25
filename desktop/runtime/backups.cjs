'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const pattern=/^Platinum-study-(\d{4}-\d\d-\d\d)-(\d{13})-[a-f0-9]{12}\.json$/;
function backups(profile){
  const dir=path.join(profile,'Study Backups');
  let serial=Promise.resolve();
  async function list(){
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    return (await fs.readdir(dir)).filter(n=>pattern.test(n)).sort().reverse();
  }
  async function save(json){
    if(typeof json!=='string'||Buffer.byteLength(json)>16*1024*1024)throw Error('Слишком большая копия.');
    const data=JSON.parse(json);
    if(data?.format!=='platinum-study'||data.version!==1||!Array.isArray(data.cards))throw Error('Неверная копия.');
    if(!data.cards.length)return;
    const hash=createHash('sha256').update(JSON.stringify(data.cards)).digest('hex').slice(0,12);
    const previous=await list();
    if(previous[0]?.endsWith('-'+hash+'.json'))return;
    const now=new Date();
    const temp=path.join(dir,'.'+randomUUID()+'.tmp');
    const target=path.join(dir,'Platinum-study-'+now.toISOString().slice(0,10)+'-'+now.getTime()+'-'+hash+'.json');
    try{
      await fs.writeFile(temp,json,{flag:'wx',mode:0o600,flush:true});
      await fs.rename(temp,target);
    }finally{await fs.unlink(temp).catch(()=>{});}
    // Keep the latest two versions plus one snapshot per day for seven days
    // of use. Unrelated files are never part of the rotation.
    const days=new Set();
    for(const [i,name] of (await list()).entries()){
      const day=pattern.exec(name)[1];
      if(i<2 || (!days.has(day)&&days.size<7))days.add(day);
      else await fs.unlink(path.join(dir,name));
    }
  }
  return {dir, async latest(){const [last]=await list();return last?Number(pattern.exec(last)[2]):null;},
    save(json){const next=serial.then(()=>save(json));serial=next.catch(()=>{});return next;}};
}
module.exports={backups};
