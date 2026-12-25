'use strict';
// Stage a downloads page next to a Pages build, or keep the offline links.
const path=require('node:path');
const fs=require('node:fs');
const {version}=require('./package.json');
const [destination,base='./']=process.argv.slice(2);
if(!destination)throw Error('Usage: node desktop/site.cjs OUTPUT_DIR [--published | HTTPS_ASSET_DIRECTORY]');
let source=fs.readFileSync(path.join(__dirname,'download.html'),'utf8');
if(!source.includes('Platinum-Dict-'+version+'-Windows-x64-Installer.exe'))throw Error('Refresh package links for '+version);
if(base==='--published'){
  // Published tags move independently from the desktop preview branch.
  const published='0.4.3',tag='desktop-0.4.3-coffee';
  const repo='https://github.com/twwilightpretender/slovar';
  const assets=repo+'/releases/download/'+tag+'/';
  const docs=repo+'/blob/'+tag+'/desktop/';
  source=source.replaceAll(version,published)
    .replace(/href="Platinum-Desktop-[^"]+\.png".*?<\/a>/,'href="https://twwilightpretender.github.io/slovar/">Открыть веб-версию →</a>')
    .replace(/<section class="extras"[\s\S]*?<\/section>/,`<section class="extras" aria-label="Другие версии">
 <article><small>01 · БРАУЗЕР</small><h3>Читать онлайн</h3><p>На телефоне откройте книгу на сайте. Прогресс хранится в вашем браузере.</p>
 <a href="https://twwilightpretender.github.io/slovar/">Открыть словарь →</a></article>
 <article><small>02 · БЕТА 0.5</small><h3>Заглянуть в 0.6</h3><p>Подготовьте слова к новой главе. У беты свой профиль, распакуйте её в отдельную папку.</p>
 <a href="${repo}/releases/tag/desktop-0.5.0-beta.1">Скачать бету →</a></article>
 <article><small>03 · СПРАВКА</small><h3>Начать читать</h3><p>Узнайте, как подключить словари, открыть книгу и сделать карточки из цитат.</p>
 <a lang="en" href="${docs}GUIDE.en.md">English guide →</a></article>
</section>`)
    .replace(/<p>В [\d.]+ выберите «Данные → Копия с паролем… → Весь учебный профиль»\..*?<\/p>/,
      '<p>В 0.4.3 доступны отдельные копии с паролем для прогресса и книг. Сохраните оба файла.</p>')
    .replace(/href="Platinum-Desktop-[^"]+\.md" download/,'href="'+docs+'README.md"')
    .replace(/href="Platinum-Dict-[^"]+-SHA256SUMS.txt"/,'href="'+assets+'SHA256SUMS.txt"')
    .replace(/href="(Platinum-Dict-[^"]+)" download/g,'href="'+assets+'$1"');
  if(source.includes('href="Platinum-')||source.split(assets).length!==8)throw Error('Incomplete published download links');
}else if(base!=='./'){
  const url=new URL(base);
  if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password||!url.pathname.endsWith('/')||url.href!==base)
    throw Error('Use an absolute HTTPS directory URL ending with a slash.');
  source=source.replace('<base href="./">','<base href="'+base+'">');
}
const directory=path.join(path.resolve(destination),'desktop');
fs.mkdirSync(directory,{recursive:true});
fs.writeFileSync(path.join(directory,'index.html'),source);
