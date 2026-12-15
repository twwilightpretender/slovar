import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const bundle = await rolldown({
  input: 'src/core/reading-picks.ts',
  plugins: [{
    name: 'export-coverage-for-check',
    transform(code, id) {
      if (id.endsWith('/reading-picks.ts')) {
        return `${code}\nexport { collectCoverage, MAX_COVERAGE_TYPES } from './coverage';`;
      }
    },
  }],
});
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { readingPicks, collectCoverage, MAX_COVERAGE_TYPES } = await import(
  'data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64')
);

const collect = (...paragraphs) => collectCoverage(paragraphs.map((text, i) => ({ title: `Section ${i + 1}`, text })));
const picks = (corpus, language, known = new Set(), limit) => readingPicks(corpus, language, known, limit)
  .map(index => corpus.words[index].word);

const french = await collect(
  'L’ontologie est au cœur de l’herméneutique. Nous avons à faire avec la phénoménologie. ' +
  'Le monde, le monde, le monde. XXVIII 1998 PDF ontolo-gie xyyyyn 9chap.',
  "Notre ontologie serait-elle encore l'ontologie s’il n’y avait que l’épistémologie ? " +
  'Cet ouvrage parle aussi d’ontologie et d’herméneutique.',
);
const frenchPicks = picks(french, 'fr-CA');
assert.equal(frenchPicks[0], 'ontologie');
assert.deepEqual(frenchPicks.filter(word => word.includes('ontologie')), ['ontologie']);
for (const term of ['herméneutique', 'épistémologie', 'phénoménologie']) {
  assert.ok(frenchPicks.some(word => word === term || word.endsWith("'" + term)), term);
}
assert.ok(!frenchPicks.slice(0, 4).includes('monde'));
for (const term of ['est', 'avons', 'faire', 'avait', 'nous', 'xxviii', 'pdf', 'ontolo-gie', 'xyyyyn', '9chap']) {
  assert.ok(!frenchPicks.includes(term), term);
}
assert.ok(picks(french, 'fr', new Set([' D’ONTOLOGIE ', 'HERME\u0301NEUTIQUE'])).every(word => !/ontologie|herméneutique/u.test(word)));

const english = await collect(
  'We have been here. Some people do what others said. Intersubjectivity, dialectics, dialectics, dialectics, dialectics. ' +
  'Aporia and self-consciousness. A transcen-dental frag-ment. Belief, belief’s.',
  'They had done it before. Intersubjectivity presupposes a frame of reference. ' + 'People. '.repeat(24),
);
const englishPicks = picks(english, 'en');
assert.deepEqual(englishPicks.slice(0, 2), ['intersubjectivity', 'dialectics']);
assert.ok(englishPicks.includes('self-consciousness'));
assert.ok(englishPicks.includes('aporia'));
assert.deepEqual(englishPicks.filter(word => word.includes('belief')), ['belief']);
assert.ok(englishPicks.indexOf('aporia') < englishPicks.indexOf('people'));
for (const term of ['have', 'been', 'others', 'said', 'had', 'done', 'transcen-dental', 'frag-ment']) {
  assert.ok(!englishPicks.includes(term), term);
}
english.words.find(row => row.word === 'presupposes').lemmas = ['Presuppose'];
assert.ok(!picks(english, 'EN_us', new Set([' Presuppose '])).includes('presupposes'));

const german = await collect(
  'Das Bewusstsein kann sich auf die Gegenständlichkeit beziehen. ' +
  'Wir werden eine Erkenntnis haben, die man nicht machen muss. Das ist so gewesen.',
  'Eine Erkenntnis des Bewusstseins wäre möglich. Die Gegenständlichkeit hängt mit der Anschauung zusammen.',
);
const germanPicks = picks(german, 'de');
assert.deepEqual(germanPicks.slice(0, 2), ['erkenntnis', 'gegenständlichkeit']);
assert.ok(germanPicks.includes('anschauung'));
for (const term of ['das', 'die', 'eine', 'sich', 'kann', 'werden', 'haben', 'machen', 'ist', 'gewesen', 'wäre', 'muss', 'nicht']) {
  assert.ok(!germanPicks.includes(term), term);
}
const studied = picks(german, 'de', new Set([' BEWUSSTSEIN', 'GEGENSTA\u0308NDLICHKEIT ']));
assert.ok(!studied.includes('bewusstsein') && !studied.includes('gegenständlichkeit'));
assert.ok(studied.includes('bewusstseins'));

const short = await collect('Une aporie.');
assert.deepEqual(picks(short, 'fr'), ['aporie']);
assert.deepEqual(picks(short, 'it'), []);
assert.deepEqual(picks(english, 'en', new Set(), 0), []);
assert.deepEqual(picks(english, 'en', new Set(), 1), ['intersubjectivity']);
assert.deepEqual(picks(await collect('I am here and it is with you.'), 'en'), []);

const full = await collect(Array.from({ length: MAX_COVERAGE_TYPES }, (_, i) => {
  const suffix = Array.from(i.toString(26), digit => String.fromCharCode(97 + parseInt(digit, 26))).join('');
  return `lex${suffix}ical`;
}).join(' '));
assert.equal(full.words.length, MAX_COVERAGE_TYPES);
const fullPicks = readingPicks(full, 'en', new Set());
assert.equal(fullPicks.length, 20);
assert.equal(new Set(fullPicks).size, fullPicks.length);
assert.ok(fullPicks.every(index => full.words[index]));
assert.deepEqual(readingPicks(full, 'en', new Set()), fullPicks);

console.log('Reading picks for French, German and English, learned forms, elisions, recurrence, noise and corpus limit PASS');
