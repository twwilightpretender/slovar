import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {dictionaryCover} from '../src/core/dictionary-cover.ts';
const ids=Array.from({length:2048},(_,i)=>'English/Dictionary '+i+'/same-title.mdx');
assert.equal(new Set(ids.map(dictionaryCover)).size,ids.length);
assert.equal(dictionaryCover(ids[0]),dictionaryCover(ids[0]));
assert.notEqual(dictionaryCover('Folder A/same.mdx'),dictionaryCover('Folder B/same.mdx'));
assert.ok(!decodeURIComponent(dictionaryCover('private path/example.mdx')).includes('private path'));
if(process.argv[2]){
 const paths=await readdir(process.argv[2],{recursive:true});
 const sourceIds=paths.filter(p=>/\.(?:mdx|dsl(?:\.dz)?|ifo|slob|bgl|gls)$/i.test(p)&&!/_abrv\.dsl(?:\.dz)?$/i.test(p));
 assert.equal(new Set(sourceIds.map(dictionaryCover)).size,sourceIds.length);
 console.log('Local library identities: '+sourceIds.length+' distinct cover designs (no article content read).');
}
console.log('2048 synthetic IDs, equal titles with distinct IDs, repeatability and path privacy PASS');
