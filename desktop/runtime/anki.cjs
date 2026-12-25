'use strict';
// Anki's legacy .apkg is a ZIP of a SQLite v11 collection and a media map.
// No Anki installation, renderer filesystem access or external library needed.
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {crc32,deflateRawSync}=require('node:zlib');

const modelId=1751931692724;
const root='Platinum';
function validate(rows){
  const invalid=()=>{throw Error('Проверьте размер и содержимое карточек.');};
  if(!Array.isArray(rows)||!rows.length||rows.length>16000)invalid();
  let total=0;
  const seen=new Set();
  const field=(s,max)=>typeof s==='string'&&s.length<=max&&s.trim()&&
    !/[\x00-\x1f\x7f<>\[\]{}\\]/u.test(s.replaceAll('<br>',''));
  for(const row of rows){
    if(!row||typeof row.guid!=='string'||!/^pd[a-f0-9]{32}$/.test(row.guid)||seen.has(row.guid)||
       !field(row.front,2048)||!field(row.back,16000)||typeof row.deck!=='string'||
       !/^Platinum::[^\x00-\x1f\x7f:"<>\[\]{}\\]{1,80}$/u.test(row.deck))invalid();
    seen.add(row.guid);
    total+=row.front.length+row.back.length+row.deck.length;
    if(total>16*1024*1024)invalid();
  }
}

function model(){
  return {id:modelId,name:'Platinum Dict',type:0,mod:1751931692,usn:0,sortf:0,did:null,
    flds:['Front','Back'].map((name,ord)=>({name,ord,sticky:false,rtl:false,font:'Arial',size:20})),
    tmpls:[{name:'Platinum',ord:0,qfmt:'<div dir="auto">{{Front}}</div>',
      afmt:'{{FrontSide}}<hr id="answer"><div dir="auto" class="meaning">{{Back}}</div>',
      bqfmt:'',bafmt:'',did:null}],
    css:'.card{font:26px/1.45 Georgia,serif;text-align:center;overflow-wrap:anywhere;padding:16px}.meaning{font-size:21px}hr{width:3em;border:0;border-top:2px solid #c98d4f;margin:18px auto}',
    latexPre:'',latexPost:'',latexsvg:false,req:[[0,'all',[0]]]};
}
function collection(db,rows){
  const now=Date.now(),seconds=Math.floor(now/1000);
  const decks={},ids=new Map();
  function add(name,id){
    decks[id]={id,name,mod:seconds,usn:0,lrnToday:[0,0],revToday:[0,0],newToday:[0,0],timeToday:[0,0],
      collapsed:false,browserCollapsed:false,desc:'',dyn:0,conf:1,extendNew:0,extendRev:0};
    ids.set(name,id);
  }
  add('Default',1);add(root,modelId+1);
  for(const {deck} of rows)if(!ids.has(deck))add(deck,modelId+ids.size);
  db.exec(`PRAGMA journal_mode=MEMORY;
    BEGIN;
    CREATE TABLE col(id INTEGER PRIMARY KEY,crt INTEGER,mod INTEGER,scm INTEGER,ver INTEGER,dty INTEGER,usn INTEGER,ls INTEGER,conf TEXT,models TEXT,decks TEXT,dconf TEXT,tags TEXT);
    CREATE TABLE notes(id INTEGER PRIMARY KEY,guid TEXT,mid INTEGER,mod INTEGER,usn INTEGER,tags TEXT,flds TEXT,sfld INTEGER,csum INTEGER,flags INTEGER,data TEXT);
    CREATE TABLE cards(id INTEGER PRIMARY KEY,nid INTEGER,did INTEGER,ord INTEGER,mod INTEGER,usn INTEGER,type INTEGER,queue INTEGER,due INTEGER,ivl INTEGER,factor INTEGER,reps INTEGER,lapses INTEGER,left INTEGER,odue INTEGER,odid INTEGER,flags INTEGER,data TEXT);
    CREATE TABLE revlog(id INTEGER PRIMARY KEY,cid INTEGER,usn INTEGER,ease INTEGER,ivl INTEGER,lastIvl INTEGER,factor INTEGER,time INTEGER,type INTEGER);
    CREATE TABLE graves(usn INTEGER,oid INTEGER,type INTEGER);
    CREATE INDEX ix_notes_usn ON notes(usn);
    CREATE INDEX ix_cards_usn ON cards(usn);
    CREATE INDEX ix_revlog_usn ON revlog(usn);
    CREATE INDEX ix_cards_nid ON cards(nid);
    CREATE INDEX ix_cards_sched ON cards(did,queue,due);
    CREATE INDEX ix_revlog_cid ON revlog(cid);
    CREATE INDEX ix_notes_csum ON notes(csum);`);
  db.prepare("INSERT INTO col VALUES(1,?,?,?,11,0,0,0,?,?,?,'{}','{}')").run(
    seconds,now,now,JSON.stringify({nextPos:rows.length+1,curDeck:1,activeDecks:[1]}),
    JSON.stringify({[modelId]:model()}),JSON.stringify(decks));
  const note=db.prepare("INSERT INTO notes VALUES(?,?,?,?,-1,' Platinum ',?,?,?,0,'')");
  const card=db.prepare("INSERT INTO cards VALUES(?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,'')");
  rows.forEach(({guid,front,back,deck},i)=>{
    const id=now-rows.length+i;
    // Anki uses the plain sort field and the first four SHA-1 bytes for duplicate lookup.
    const plain=front.replaceAll('<br>','').replace(/&#(\d{1,3});/g,(_m,n)=>String.fromCodePoint(Number(n)));
    const checksum=createHash('sha1').update(plain).digest().readUInt32BE();
    note.run(id,guid,modelId,seconds,front+'\x1f'+back,plain,checksum);
    card.run(id,id,ids.get(deck),seconds,i+1);
  });
  db.exec('COMMIT');
}

// Only two fixed ASCII entry names and small bounded files are ever written.
function zip(bytes){
  const body=[],directory=[];
  let offset=0;
  for(const [name,source] of [['collection.anki2',bytes],['media',Buffer.from('{}')]]){
    const data=deflateRawSync(source);
    const header=Buffer.alloc(30+name.length);
    header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);
    header.writeUInt16LE(8,8);header.writeUInt16LE(33,12);
    header.writeUInt32LE(crc32(source),14);
    header.writeUInt32LE(data.length,18);header.writeUInt32LE(source.length,22);
    header.writeUInt16LE(name.length,26);header.write(name,30);
    const record=Buffer.alloc(46+name.length);
    record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,4);
    header.copy(record,6,4,30);record.writeUInt32LE(offset,42);record.write(name,46);
    body.push(header,data);directory.push(record);
    offset+=header.length+data.length;
  }
  const end=Buffer.alloc(22),central=Buffer.concat(directory);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length,8);end.writeUInt16LE(directory.length,10);
  end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,central,end]);
}

async function saveAnki(dialog,win,documents,rows){
  validate(rows);
  const choice=await dialog.showSaveDialog(win,{title:'Сохранить набор Anki',
    defaultPath:path.join(documents,'Platinum-'+new Date().toISOString().slice(0,10)+'.apkg'),
    filters:[{name:'Anki',extensions:['apkg']}]});
  if(choice.canceled||!choice.filePath)return false;
  const file=choice.filePath;
  if(!/\.apkg$/i.test(file)||path.basename(file).includes(':'))throw Error('Выберите имя с расширением .apkg');
  const {DatabaseSync}=require('node:sqlite');
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'platinum-anki-'));
  const filename=path.join(tmp,'collection.anki2');
  try{
    const db=new DatabaseSync(filename);
    try{collection(db,rows);}finally{db.close();}
    const data=zip(await fs.readFile(filename));
    await fs.writeFile(file,data,{flag:'wx',mode:0o600,flush:true});
    return true;
  }catch(error){
    if(error.code==='EEXIST')throw Error('Такой файл уже есть. Сохраните набор под новым именем.');
    throw Error('Не удалось сохранить набор Anki. Проверьте права на запись и свободное место.');
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
module.exports={saveAnki};
