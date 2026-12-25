'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

// The program may create a new PDF only. Never open an existing file for
// writing, even if a platform's save panel offered an overwrite prompt.
async function savePdf(dialog,win,documents,name,bytes){
  if(typeof name!=='string'||!(bytes instanceof Uint8Array)||bytes.length>160*1024*1024||
    Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')throw Error('Не удалось подготовить копию PDF.');
  const base=path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/\.pdf$/i,'').slice(0,160);
  const choice=await dialog.showSaveDialog(win,{title:'Сохранить новую копию PDF',
    defaultPath:path.join(documents,(base||'Platinum-annotated')+'.pdf'),
    filters:[{name:'PDF',extensions:['pdf']}]});
  if(choice.canceled||!choice.filePath)return false;
  const file=choice.filePath;
  if(!/\.pdf$/i.test(file)||path.basename(file).includes(':'))throw Error('Выберите имя с расширением .pdf');
  let stream;
  try{
    stream=await fs.open(file,'wx',0o600);
    await stream.writeFile(bytes);
    await stream.sync();
    return true;
  }catch(error){
    if(error.code==='EEXIST')throw Error('Такой файл уже есть. Сохраните копию под новым именем.');
    throw Error('Копия не сохранена. Проверьте права на запись и свободное место.');
  }finally{await stream?.close();}
}
module.exports={savePdf};
