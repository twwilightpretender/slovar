'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {archive}=require('./zip.cjs');

const token=id=>createHash('sha256').update(id).digest('hex').slice(0,12);
const plain=text=>text.normalize('NFC').replace(/[\p{Cc}\p{Cf}]+/gu,' ').replace(/\s+/gu,' ').trim();
// No imported text can become front matter, executable HTML, a template,
// an embedded file or an Obsidian command. Only generated links are active.
const literal=text=>plain(text).replace(/[^\p{L}\p{M}\p{N} ,.;!?—–…«»’“”()]/gu,c=>'&#'+c.codePointAt(0)+';');
const block=text=>text.split(/\r\n?|\n|\u2028|\u2029/u).map(s=>'> '+literal(s)).join('\n');
function render(rows,english=false){
  if(!Array.isArray(rows)||!rows.length||rows.length>20000)throw Error('Выберите до 20 000 заметок.');
  const say=(ru,en)=>english?en:ru,groups=new Map(),seen=new Set();
  let length=0;
  for(const item of rows){
    if(!item||typeof item!=='object')throw Error('Bad note');
    for(const k of ['id','book','title','author','source','section','quote','comment','created']){
      const value=item[k];
      if(typeof value!=='string'||value.length>1000000)throw Error('Bad note');
      length+=value.length;
    }
    if(!item.book||!item.id||seen.has(item.id)||!Number.isSafeInteger(item.position)||item.position<0||
       length>16000000)throw Error('Не удалось проверить размер или состав заметок.');
    seen.add(item.id);
    if(!groups.has(item.book))groups.set(item.book,[]);
    groups.get(item.book).push(item);
  }
  const index=['---','tags: [platinum, reading]','---','','# '+say('Мои заметки','Reading notes'),'',
    say('Книг','Books')+' · '+groups.size+'   /   '+say('Заметок','Notes')+' · '+rows.length,''];
  const files=[],home='Platinum Index';
  for(const [id,items] of groups){
    const first=items[0],name=Array.from(plain(first.title).replace(/[^\p{L}\p{M}\p{N} _-]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,54).join('')||'Book';
    const stem=name+' - '+token(id);
    const title=literal(first.title)||say('Без названия','Untitled');
    const lines=['---','tags: [platinum, reading]','---','','[['+home+'|'+say('Все книги','All books')+']]','','# '+title,''];
    index.push('- [['+stem+'|'+name+']] · '+items.length);
    if(first.author)lines.push(literal(first.author),'');
    if(first.source)lines.push(literal(first.source),'');
    for(const n of items){
      const section=literal(n.section);
      const where=section?section+' · ':'';
      lines.push('## '+where+say('Позиция ','Position ')+n.position,'');
      if(n.quote)lines.push(block(n.quote),'');
      if(n.comment)lines.push('**'+say('Заметка','Note')+'**','',block(n.comment),'');
      lines.push(literal(n.created.slice(0,10))+' ^pd-'+token(n.id),'');
    }
    files.push([stem+'.md',Buffer.from(lines.join('\n'))]);
  }
  return [[home+'.md',Buffer.from(index.join('\n')+'\n')],...files];
}
async function saveObsidian(dialog,win,documents,request){
  if(!request||!['folder','zip'].includes(request.mode))throw Error('Выберите способ экспорта.');
  const files=render(request.notes,request.english===true);
  const title='Platinum Notes '+new Date().toISOString().slice(0,10);
  if(request.mode==='folder'){
    const choice=await dialog.showOpenDialog(win,{title:'Выберите папку хранилища Obsidian',properties:['openDirectory','createDirectory']});
    if(choice.canceled||!choice.filePaths?.length)return null;
    // Create an independent subfolder. Never update vault config, plugins,
    // the original book, or a previous export.
    const dest=await fs.mkdtemp(path.join(choice.filePaths[0],title+' - '));
    for(const [name,bytes] of files.slice(1))await fs.writeFile(path.join(dest,name),bytes,{flag:'wx',mode:0o600});
    await fs.writeFile(path.join(dest,files[0][0]),files[0][1],{flag:'wx',mode:0o600,flush:true});
    return path.basename(dest);
  }
  const choice=await dialog.showSaveDialog(win,{title:'Заметки для Obsidian',defaultPath:path.join(documents,title+'.zip'),filters:[{name:'ZIP',extensions:['zip']}]});
  if(choice.canceled||!choice.filePath)return null;
  if(!/\.zip$/i.test(choice.filePath)||path.basename(choice.filePath).includes(':'))throw Error('Укажите новое имя файла .zip.');
  try{
    await fs.writeFile(choice.filePath,archive(files),{flag:'wx',mode:0o600,flush:true});
  }catch(error){
    if(error.code==='EEXIST')throw Error('Файл уже существует. Выберите новое имя.');
    throw error;
  }
  return path.basename(choice.filePath);
}
module.exports={saveObsidian,render};
