import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { profileLanguages } from '../src/linguistics/languages.ts';

const digest = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const assets = async (root, dir) => (await readdir(path.join(root,dir), {recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile()).map(entry=>path.relative(root,path.join(entry.parentPath,entry.name))).sort();

async function compare(privateDir) {
  const pages = await realpath('dist'), server = await realpath(privateDir);
  assert.notEqual(pages, server, 'Choose the independent private build');
  await readFile(path.join(server,'index.html'));
  let compared = 0;
  for (const dir of [...profileLanguages, 'en-lex', 'en-plus']) {
    const files = await assets(pages, dir);
    assert.ok(files.includes(path.join(dir,'manifest.json')), 'Missing manifest for ' + dir);
    assert.deepEqual(await assets(server,dir),files,'Different file list in '+dir);
    for (const relative of files) {
      assert.equal(await digest(path.join(server, relative)), await digest(path.join(pages, relative)), relative);
      compared++;
    }
  }
  for(const [name,pattern] of [
    ['course content', /^study-texts-.*\.js$/],
    ['PDF writer', /^reader-pdf-writer\.worker-.*\.js$/],
  ]){
    const hashes = async root => {
      const files = (await readdir(path.join(root,'assets'))).filter(file=>pattern.test(file));
      assert.ok(files.length, 'Missing ' + name);
      return (await Promise.all(files.map(file=>digest(path.join(root,'assets',file))))).sort();
    };
    assert.deepEqual(await hashes(server),await hashes(pages),'Different '+name);
  }
  for(const file of ['licenses/pdf-lib.txt','assets/pdf-support/LICENSE']){
    assert.equal(await digest(path.join(server,file)),await digest(path.join(pages,file)),file);
  }
  console.log('Matching Pages and private course content, PDF writer, PDF licenses and %d language files.', compared);
}

// An independently built server directory is read only. Only a temporary
// directory created by this process can ever be a build or cleanup target.
if (process.argv.length === 2) {
  const output = await mkdtemp(path.join(tmpdir(), 'slovar-private-'));
  try {
    await build({mode:'private-unified',logLevel:'error',build:{outDir:output}});
    await compare(output);
  } finally {
    await rm(output,{recursive:true,force:true});
  }
} else if(process.argv.length===4 && process.argv[2]==='--compare') {
  await compare(process.argv[3]);
} else {
  throw Error('Usage: node tools/release-language-check.mjs [--compare PATH_TO_PRIVATE_BUILD]');
}
