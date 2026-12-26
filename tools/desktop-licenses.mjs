// Offline desktop notice builder and independent verification of the outputs.
// Run from the repository root with Node 24, after npm ci.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import starter from '../desktop/runtime/starter-list.cjs';

const args=process.argv.slice(2);
const check=args.includes('--check'),required=args.includes('--require-starter');
const out=resolve(args.find(a=>!a.startsWith('--'))??'desktop/dist');
const read=file=>readFileSync(file,'utf8');
const parse=file=>JSON.parse(read(file));
const digest=b=>createHash('sha256').update(b).digest('hex');
const hashes={};
const file=relative=>join(out,relative);
const has=name=>existsSync(file(name));
const hash=async path=>{
 const h=createHash('sha256');
 for await(const part of createReadStream(path))h.update(part);
 return h.digest('hex');
};
async function verify(name,original){
 const sum=await hash(file(name));
 if(original)assert.equal(sum,await hash(original),'Changed or missing notice or asset '+name);
 hashes[name]=sum;
 return sum;
}
function emit(name,bytes){
 const body=Buffer.from(bytes);
 if(check)assert.equal(digest(readFileSync(file(name))),digest(body),'Stale or changed '+name);
 else writeFileSync(file(name),body);
 hashes[name]=digest(body);
}

assert.ok(has('index.html')&&has('assets/ocr/NOTICE.txt'),'Build the desktop client and OCR files first');
if(!check)mkdirSync(file('licenses'),{recursive:true});
const app=parse('desktop/package.json');
const catalog=parse('src/editions/catalogue.json');
const npm=[];
const permitted=new Set(['Apache-2.0','MIT','MPL-2.0','BSD-2-Clause','BSD-3-Clause','BlueOak-1.0.0','ISC','(MIT AND Zlib)','0BSD']);
for(const lock of ['package-lock.json','desktop/package-lock.json']){
 const {packages}=parse(lock);
 for(const [path,meta] of Object.entries(packages)){
  if(!path)continue;
  assert.ok(permitted.has(meta.license)&&meta.version&&meta.integrity,'Review new or missing npm license for '+path);
  npm.push({lock,path,version:meta.version,license:meta.license,integrity:meta.integrity,
   dev:!!meta.dev,optional:!!meta.optional});
 }
}
assert.equal(app.devDependencies.electron,npm.find(p=>p.path==='node_modules/electron').version);
const texts=[
 '@caitun/speex/LICENSE','ts-fsrs/LICENSE','@open-spaced-repetition/srs-kit/LICENSE',
 'pdf-lib/LICENSE.md','@pdf-lib/upng/LICENSE','@pdf-lib/standard-fonts/LICENSE.md','pdfjs-dist/LICENSE',
 'pako/LICENSE','tslib/LICENSE.txt','tslib/CopyrightNotice.txt','tesseract.js/LICENSE.md',
 'tesseract.js-core/LICENSE','tesseract.js-core/README.md','bmp-js/LICENSE','zlibjs/LICENSE',
 'regenerator-runtime/LICENSE','is-url/LICENSE-MIT','wasm-feature-detect/LICENSE'
];
const labels=texts.map(name=>{
 const part=name.slice(0,name.lastIndexOf('/'));
 const actual=parse('node_modules/'+part+'/package.json');
 const slot=npm.find(p=>p.lock==='package-lock.json'&&p.path==='node_modules/'+part);
 assert.ok(slot&&actual.version===slot.version,'Installed package differs from the lock file '+part);
 return [name+' · '+slot.version,read('node_modules/'+name)].join('\n\n');
});
const deflate=read('node_modules/pako/lib/zlib/deflate.js');
const notice=deflate.match(/\/\/ \(C\) 1995-[\s\S]+?any source distribution\./u);
assert.ok(notice,'Re-check the pako zlib notice');
labels.push('pako · Zlib\n\n'+notice[0]);
labels.push('idb-keyval · Apache-2.0 · https://github.com/jakearchibald/idb-keyval\n'+read('node_modules/wasm-feature-detect/LICENSE'));
emit('licenses/npm.txt',labels.join('\n\n'+('='.repeat(64))+'\n\n')+'\n');
emit('licenses/MPL-2.0.txt',read('node_modules/lightningcss/LICENSE'));
emit('licenses/ocr-components.txt',read('desktop/pack-tools/ocr-credits.txt'));
emit('licenses/room.txt',read('src/assets/room/README.md'));
emit('THIRD-PARTY.txt',read('desktop/THIRD-PARTY.md'));
assert.ok(catalog.length&&catalog.every(item=>item.rights?.trim()&&item.author?.trim()&&item.source?.trim()&&item.title?.trim()),
 'Missing attribution in Platinum Readers');
emit('licenses/readers.txt',catalog.map(e=>[e.id+' · '+e.title,e.author+' · '+e.year,e.source,e.rights].join('\n')).join('\n\n')+'\n');

// Distribution of the lexical data is separable. Keep every license, notice
// and machine-readable data file byte-identical to public/ and its manifest.
const languageDirectories=['fr','en','en-lex','en-plus','de','la','grc'];
for(const dir of languageDirectories){
 const manifest=parse('public/'+dir+'/manifest.json');
 for(const name of readdirSync('public/'+dir).sort()){
  const entry=dir+'/'+name;
  await verify(entry,'public/'+entry);
 }
 for(const [name,sum] of Object.entries(manifest))assert.equal(hashes[dir+'/'+name],sum,'Language manifest mismatch '+dir+'/'+name);
}
for(const name of [
 'fr/LICENSE','fr/Lefff-LICENSE','fr/myThes-NOTICE','fr/myThes-LGPL-2.1','fr/Grammalecte-NOTICE',
 'fr/Wiktionary-aux-NOTICE','fr/UD-French-GSD-NOTICE','en/AGID-README','en/NOTICE','de/NOTICE',
 'en-lex/NOTICE','en-lex/WORDNET-LICENSE','en-lex/ROGET-NOTICE','en-lex/UD-LICENSE','en-lex/UD-README',
 'en-plus/NOTICE','en-plus/CMU-LICENSE','en-plus/VN-LICENSE','en-plus/MORPHYNET-README',
 'de/OpenThesaurus-LICENSE','grc/NOTICE','la/NOTICE'
])assert.ok(hashes[name+'.txt'],'Missing notice '+name);
for(const name of ['fonts/SourceSerif4-OFL','licenses/caitun-speex-MIT','licenses/libspeex-BSD','licenses/pdf-lib','licenses/ts-fsrs-MIT']){
 await verify(name+'.txt','public/'+name+'.txt');
}
for(const folder of ['cmaps','iccs','standard_fonts','wasm']){
 for(const notice of readdirSync('node_modules/pdfjs-dist/'+folder).filter(f=>f.startsWith('LICENSE')).sort()){
  await verify('assets/pdf-support/'+folder+'/'+notice,'node_modules/pdfjs-dist/'+folder+'/'+notice);
 }
}
await verify('assets/pdf-support/LICENSE','node_modules/pdfjs-dist/LICENSE');
const ocr={
 'worker.min.js':'tesseract.js/dist/worker.min.js',
 'worker.min.js.LICENSE.txt':'tesseract.js/dist/worker.min.js.LICENSE.txt',
 'tesseract-license.txt':'tesseract.js/LICENSE.md',
 'tesseract-core-license.txt':'tesseract.js-core/LICENSE',
};
for(const flavor of ['','simd-','relaxedsimd-']){
 const name='tesseract-core-'+flavor+'lstm.wasm.js';
 ocr[name]='tesseract.js-core/'+name;
}
for(const language of ['eng','rus','fra','deu']){
 const name=language+'.traineddata.gz';
 ocr[name]='@tesseract.js-data/'+language+'/4.0.0_best_int/'+name;
}
for(const [name,source] of Object.entries(ocr))await verify('assets/ocr/'+name,'node_modules/'+source);
await verify('assets/ocr/NOTICE.txt');
const map=parse('node_modules/tesseract.js/dist/worker.min.js.map');
for(const [module,sha] of Object.entries({
 buffer:'c25853fd31addfce188b01061fe85bfe667d5fb6c7a7bbb1c83d0ddfd8627acc',
 ieee754:'fe3e2b20c1ebb57c3b390c8f685ad1e04e6f493517fa7e432f4351bb77a1a4d0',
 'base64-js':'829eadd8a1a441d25be0cb93b00e16a0d0c20fd294db95d8f2ed87e6954b7182'
})){
 const index=map.sources.indexOf('webpack://tesseract.js/./node_modules/'+module+'/index.js');
 assert.ok(index>=0&&digest(map.sourcesContent[index])===sha,'Review bundled OCR worker license '+module);
}

const components={};
for(const path of ['room/purr-1.wav','room/purr-2.wav','SourceSerif4Variable-Roman.woff2','platinum-pixel-ui.woff2',
 ...readdirSync('src/assets/platinum-covers').sort().map(p=>'platinum-covers/'+p)])components[path]=await hash('src/assets/'+path);
const jsOrCss=readdirSync(file('assets')).filter(n=>/\.(?:css|js)$/.test(n));
for(const part of ['room/purr-1.wav','room/purr-2.wav','platinum-pixel-ui.woff2','SourceSerif4Variable-Roman.woff2']){
 const encoded=readFileSync('src/assets/'+part).toString('base64');
 const suffix=part.split('.').at(-1);
 const loose=readdirSync(file('assets')).find(n=>n.endsWith('.'+suffix)&&digest(readFileSync(file('assets/'+n)))===components[part]);
 assert.ok(loose||jsOrCss.some(n=>read(file('assets/'+n)).includes(encoded)),'Expected font or sound '+part);
}

const starterZip='Platinum-Start-8.zip';
let dictionaries=0;
if(has(starterZip)){
 const bytes=readFileSync(file(starterZip));
 assert.equal(digest(bytes),'308b9e6624eaea0a3116dd9db215ddd2aed00969e19883912638b611f62ee865','Unrecognised dictionary archive');
 hashes[starterZip]=digest(bytes);
 const names=new Set(starter.map(row=>row[0]));
 for(const [name,start,length,size,sum] of starter){
  // Use only known offsets from the checked-in starter manifest. No extraction.
  if(!/\.(?:dict|dict\.dz|idx|idx\.gz)$/.test(name)){
   const content=inflateRawSync(bytes.subarray(start,start+length),{maxOutputLength:size+1});
   assert.equal(digest(content),sum,name);
  }
  if(name.endsWith('.ifo')){
   dictionaries++;
   const base=name.slice(0,name.lastIndexOf('/')+1);
   const required=name.startsWith('Platinum-starter/')?['COPYING','INSTALL','README']:
    name.startsWith('Platinum-French/')?['COPYING.txt','README','copyright.txt']:['LICENSE.txt'];
   for(const notice of required)assert.ok(names.has(base+notice),'Missing dictionary notice '+base+notice);
  }
 }
 for(const folder of ['Platinum-starter','Platinum-English','Platinum-French'])assert.ok(names.has(folder+'/START.txt'));
 assert.ok(names.has('Platinum-starter/CC-BY-SA-4.0.txt')&&names.has('Platinum-starter/sources.json'));
 assert.equal(dictionaries,8);
}else if(required)throw Error('Release requires '+starterZip);

// The installation check must also catch truncated lazy chunks. Include the
// emitted bytes, since source hashes alone cannot verify a packaged renderer.
for(const name of ['index.html','help.html','help.en.html','app-icon-512.png','assets/pdf-support/wasm/openjpeg.wasm']){
 await verify(name);
}
for(const name of readdirSync(file('assets')).sort()){
 if(/^[\w.-]+\.(?:m?js|css|wasm)$/.test(name))await verify('assets/'+name);
}
const inventory={product:app.productName,version:app.version,electron:app.devDependencies.electron,
 editions:catalog.length,dictionaries,languageDirectories,sourceAssets:components,files:hashes,
 lockEntries:npm};
emit('licenses/inventory.json',JSON.stringify(inventory,null,2)+'\n');
console.log('Desktop notices · '+dictionaries+' dictionaries · '+catalog.length+' texts · '+npm.length+' npm lock entries · '+Object.keys(hashes).length+' files · '+(check?'verified':'prepared'));
