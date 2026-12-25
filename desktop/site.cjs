'use strict';
// Stage a downloads page next to an existing Pages build. No publication.
const path=require('node:path');
const fs=require('node:fs');
const {version}=require('./package.json');
const [destination,base='./']=process.argv.slice(2);
if(!destination)throw Error('Usage: node desktop/site.cjs OUTPUT_DIR [HTTPS_ASSET_DIRECTORY]');
if(base!=='./'){
  const url=new URL(base);
  if(url.protocol!=='https:'||url.search||url.hash||url.username||url.password||!url.pathname.endsWith('/')||url.href!==base)
    throw Error('Use an absolute HTTPS directory URL ending with a slash.');
}
const source=fs.readFileSync(path.join(__dirname,'download.html'),'utf8');
if(!source.includes('Platinum-Dict-'+version+'-Windows-x64-Installer.exe'))throw Error('Refresh package links for '+version);
const directory=path.join(path.resolve(destination),'desktop');
fs.mkdirSync(directory,{recursive:true});
fs.writeFileSync(path.join(directory,'index.html'),source.replace('<base href="./">','<base href="'+base+'">'));
