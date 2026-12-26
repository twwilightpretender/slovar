'use strict';
// Stage a downloads page next to a Pages build, or keep the offline links.
const path=require('node:path');
const fs=require('node:fs');
const {version}=require('./package.json');
const [destination,base='./']=process.argv.slice(2);
if(!destination)throw Error('Usage: node desktop/site.cjs OUTPUT_DIR [--published | HTTPS_ASSET_DIRECTORY]');
let source=fs.readFileSync(path.join(__dirname,'download.html'),'utf8');
const manual='Platinum-Desktop-'+version+'.md';
const files=[
  'Windows-x64-Installer.exe','Windows-x64.zip',
  'macOS-arm64.dmg','macOS-arm64.zip','macOS-x64.dmg','macOS-x64.zip'
].map(name=>'Platinum-Dict-'+version+'-'+name).concat(manual,'SHA256SUMS.txt');
for(const file of files){
  if(source.split('href="'+file+'"').length!==2)throw Error('Expected one download link for '+file);
}
if(base==='--published'){
  // Release the listed files before publishing Pages. Keep an explicit stable fallback.
  const candidate=process.env.PLATINUM_SITE_RC!=='0';
  const published=candidate?version:'0.8.0';
  const tag='desktop-'+published;
  const repo='https://github.com/twwilightpretender/slovar';
  const assets=repo+'/releases/download/'+tag+'/';
  const docs=repo+'/blob/'+tag+'/desktop/';
  for(const file of files){
    const href=file===manual&&!candidate?docs+'README.md':assets+file.replace(version,published);
    source=source.replace('href="'+file+'"','href="'+href+'"');
  }
  source=source.replace('<!-- Published release links -->',
    '<a href="'+repo+'/releases/tag/'+tag+'">Об этом выпуске</a>\n    '+
    '<a lang="en" href="'+docs+'GUIDE.en.md">English guide</a>');
  if(!candidate){
    source=source.replaceAll(version,published)
      .replace(/<span class="collection">.*?<\/span>/,'100 текстов и 1&nbsp;000 карточек')
      .replace('href="'+docs+'README.md" download','href="'+docs+'README.md"');
  }
  if(source.includes('href="Platinum-')||source.split(assets).length!==files.length+(candidate?1:0))
    throw Error('Incomplete published download links');
}else if(base!=='./'){
  const url=new URL(base);
  if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password||!url.pathname.endsWith('/')||url.href!==base)
    throw Error('Use an absolute HTTPS directory URL ending with a slash.');
  source=source.replace('<base href="./">','<base href="'+base+'">');
}
const directory=path.join(path.resolve(destination),'desktop');
fs.mkdirSync(directory,{recursive:true});
fs.writeFileSync(path.join(directory,'index.html'),source);
