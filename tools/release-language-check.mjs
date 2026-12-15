import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { profileLanguages } from '../src/linguistics/languages.ts';

// Keep the private client out of the Pages artifact, even if a check fails.
const output = await mkdtemp(path.join(tmpdir(), 'slovar-private-'));
const digest = async file => createHash('sha256').update(await readFile(file)).digest('hex');
try {
  await build({ mode: 'private-unified', logLevel: 'error', build: { outDir: output } });
  let compared = 0;
  for (const dir of [...profileLanguages, 'en-lex', 'en-plus']) {
    const files = await readdir(path.join('dist', dir), { recursive: true, withFileTypes: true });
    assert.ok(files.some(file => file.name === 'manifest.json'), 'Missing manifest for ' + dir);
    for (const entry of files.filter(file => file.isFile())) {
      const source = path.join(entry.parentPath, entry.name);
      const relative = path.relative('dist', source);
      assert.equal(await digest(path.join(output, relative)), await digest(source), relative);
      compared++;
    }
  }
  const studyFiles = async root => (await readdir(path.join(root, 'assets')))
    .filter(name => /^study-texts-.*\.js$/.test(name))
    .map(name => path.join(root, 'assets', name));
  const courses = async root => (await Promise.all((await studyFiles(root)).map(digest))).sort();
  const published = await courses('dist');
  assert.ok(published.length, 'Missing course content');
  assert.deepEqual(await courses(output), published, 'Different course content in private client');
  console.log('Matching Pages and private course content and %d language files.', compared);
} finally {
  await rm(output, { recursive: true, force: true });
}
