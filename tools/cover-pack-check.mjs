import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {rolldown} from 'rolldown';
import {chunk,header,png,raster,idat,fixturePng} from './cover-pack-fixture.mjs';
const b=await rolldown({input:{pack:'src/storage/cover-pack.ts',covers:'src/ui/platinum-covers.ts'}});
const {output}=await b.generate({format:'esm'});await b.close();
const loadModule=name=>import('data:text/javascript;base64,'+Buffer.from(output.find(o=>o.name===name).code
  .replace(/import\.meta\.glob\([^;]+\)/g,'({})')).toString('base64'));
const {readCoverPack,COVER_PACK_FILE}=await loadModule('pack');
const covers=await loadModule('covers');
const a=fixturePng(150),z=fixturePng(200);
const entry=(covers,path=COVER_PACK_FILE)=>({path,file:new File([JSON.stringify({version:1,covers})],path)});
const load=(covers,ids=['a.mdx','b.mdx'])=>readCoverPack([entry(covers)],ids);
assert.deepEqual([...await load({'a.mdx':a,'b.mdx':z,'foreign.mdx':a})],[['a.mdx','data:image/png;base64,'+a],['b.mdx','data:image/png;base64,'+z]]);
assert.equal((await load({'a.mdx':a,'b.mdx':a})).size,0);
assert.equal((await load({'a.mdx':'https://example.com/image.png','b.mdx':'PHN2Zz4='})).size,0);
assert.equal((await load({'a.mdx':a},['a.mdx','a.mdx'])).size,0);
assert.equal((await readCoverPack([entry({'a.mdx':a}),entry({'a.mdx':z})],['a.mdx'])).size,0);
assert.equal((await readCoverPack([entry({'a.mdx':a},'nested/'+COVER_PACK_FILE)],['a.mdx'])).size,0);
assert.equal((await readCoverPack([],['a.mdx'])).size,0);
assert.equal((await load({'a.mdx':a},['other/a.mdx'])).size,0);
const badFilter=raster();badFilter[257]=5;
const badCrc=Buffer.from(a,'base64');badCrc[badCrc.length-1]^=1;
const colors=chunk('PLTE',Buffer.from([255,0,0,0,0,255]));
const split=deflateSync(raster());
for(const bad of [
 png(header(500),idat(raster())),
 png(header()), // A valid IHDR and IEND with no image data.
 png(header(),chunk('IDAT')),
 png(header(),chunk('IDAT',Buffer.from('corrupt deflate'))),
 png(header(),idat(badFilter)),
 png(header(),idat(raster().subarray(0,-1))),
 png(header(),idat(Buffer.alloc(1024*1024))),
 png(header(),chunk('IDAT',split.subarray(0,4)),chunk('tEXt',Buffer.from('key\0value')),chunk('IDAT',split.subarray(4))),
 png(header(64,80,1,3),idat(Buffer.alloc(80*9))),
 badCrc,
]){
 assert.equal((await load({'a.mdx':bad.toString('base64')})).size,0);
}
const variant=png(header(64,80,1,3),colors,chunk('tRNS',Buffer.from([255,127])),idat(Buffer.alloc(80*9))).toString('base64');
const interlaced=png(header(64,80,16,6,1),idat(Buffer.alloc(64*80*8+150))).toString('base64');
assert.equal((await load({'a.mdx':variant,'b.mdx':interlaced})).size,2,'palette transparency and Adam7 RGBA16');
const splitPng=png(header(),chunk('IDAT',split.subarray(0,4)),chunk('IDAT',split.subarray(4))).toString('base64');
assert.equal((await load({'a.mdx':splitPng})).size,1,'contiguous split IDAT');
const synthetic=Object.fromEntries(Array.from({length:88},(_,i)=>[`source${i}.mdx`,fixturePng(i)]));
assert.equal((await load(synthetic,Object.keys(synthetic))).size,88);
const raw=text=>readCoverPack([{path:COVER_PACK_FILE,file:new File([text],COVER_PACK_FILE)}],['a.mdx']);
for(const text of [
 `{"version":1,"version":1,"covers":{"a.mdx":"${a}"}}`,
 `{"version":1,"covers":{"a.mdx":"${a}"},"covers":{"a.mdx":"${z}"}}`,
 `{"version":1,"covers":{"a.mdx":"${a}","a.mdx":"${z}"}}`,
 String.raw`{"version":1,"covers":{"a.mdx":"${a}","a\u002emdx":"${z}"}}`,
 `{"version":1,"covers":{"a.mdx":"${a}"},"extra":[{"k":true,"k":false}]}`,
]) assert.equal((await raw(text)).size,0);
assert.equal((await raw(JSON.stringify({version:1,covers:{'a.mdx':a},extra:[{k:'"{k":'},{k:'}'}]}))).size,1);
let decoded=false;
globalThis.createImageBitmap=async blob=>{decoded=true;assert.equal(blob.type,'image/png');throw Error('decode failed');};
try{assert.equal((await load({'a.mdx':a})).size,0);assert.ok(decoded);}
finally{delete globalThis.createImageBitmap;}
const withText=png(header(),chunk('zTXt',Buffer.concat([Buffer.from('fixture\0\0'),deflateSync(Buffer.from('text'))])),idat(raster(150)));
assert.equal((await load({'a.mdx':withText.toString('base64')})).get('a.mdx'),'data:image/png;base64,'+a);
console.log('PASS synthetic cover packs: PNG structure, dimensions, bounded decoding, 88 images, duplicate JSON keys and existing fallbacks');

const sourceId='a.mdx';
const cardA={id:'fixture-a',sourceId},cardB={id:'fixture-b',sourceId},legacy={id:'fixture-legacy',sourceId};
const generated=covers.savedCardCover(legacy);
assert.match(generated,/^data:image\/svg\+xml/);
const packA=await load({'a.mdx':a}),packB=await load({'a.mdx':z});
covers.setCoverPack(packA);
const emptyRoom=covers.launcherCovers();
assert.equal(emptyRoom.length,9);
assert.ok(emptyRoom.every(b=>b.url.startsWith('data:image/svg+xml,')));
assert.equal(new Set(emptyRoom.map(b=>b.url)).size,9);
assert.equal(covers.launcherCovers([{id:sourceId}])[0].url,packA.get(sourceId));
const scopeA=covers.coverScope();
covers.rememberCardCover(cardA,scopeA);
assert.equal(covers.savedCardCover(cardA),packA.get(sourceId));
assert.equal(covers.savedCardCover(legacy),generated);
covers.setCoverPack(packB);
assert.equal(covers.launcherCovers([{id:sourceId}])[0].url,packB.get(sourceId));
assert.ok(covers.launcherCovers([]).every(b=>b.url!==packB.get(sourceId)));
assert.equal(covers.coverById(sourceId),packB.get(sourceId));
assert.equal(covers.coverById(sourceId,scopeA),generated);
covers.rememberCardCover(cardA,scopeA); // An editor from library A saved after the switch.
covers.rememberCardCover(cardB,covers.coverScope());
assert.equal(covers.savedCardCover(cardA),generated);
assert.equal(covers.savedCardCover(cardB),packB.get(sourceId));
covers.forgetCardCover(cardB.id);
assert.equal(covers.savedCardCover(cardB),generated);
console.log('PASS saved-card artwork across libraries with the same relative source ID, stale editors and legacy cards');
