'use strict';
// Build a renderer-only release for the matching native engine. The signing
// key must be supplied from outside the checkout. Never copy it into dist.
const {createHash,sign}=require('node:crypto');
const {gzipSync}=require('node:zlib');
const fs=require('node:fs');
const path=require('node:path');
const {manifest,rank}=require('./runtime/updates.cjs');
const engine=require('./package.json').version;
const hash=b=>createHash('sha256').update(b).digest('hex');
function bundle(base,version,key){
  const blocks=[],files=[];
  for(const name of fs.readdirSync(base,{recursive:true}).sort()){
    const item=path.join(base,name);
    if(fs.lstatSync(item).isDirectory()||name==='Platinum-Start-8.zip')continue;
    if(!fs.lstatSync(item).isFile())throw Error('Unexpected non-file');
    const raw=fs.readFileSync(item),z=gzipSync(raw);
    files.push([name.split(path.sep).join('/'),raw.length,z.length,hash(raw)]);
    blocks.push(z);
  }
  const bytes=Buffer.concat(blocks);
  const payload=JSON.stringify({product:'platinum-renderer-v1',engine,version,files,sha256:hash(bytes)});
  const signature=sign(null,Buffer.from(payload),key).toString('base64');
  return {bytes,meta:Buffer.from(JSON.stringify({payload,signature}))};
}
if(require.main===module){
  const [v,file,directory]=process.argv.slice(2);
  if(!directory||rank(v)<rank(engine))throw Error('Usage: node desktop/sign-client.cjs VERSION PRIVATE_PEM OUTPUT_DIRECTORY');
  const {bytes,meta}=bundle(path.join(__dirname,'dist'),v,fs.readFileSync(file));
  manifest(meta,require('./runtime/release-key.cjs'),engine);
  const out=path.join(directory,engine);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,v+'.pdu'),bytes,{flag:'wx'});
  fs.writeFileSync(path.join(out,'manifest.json'),meta,{flag:'wx'});
}
module.exports={bundle};
