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
assert.deepEqual(germanPicks.slice(0, 3), ['bewusstsein', 'erkenntnis', 'gegenständlichkeit']);
assert.ok(germanPicks.includes('anschauung'));
for (const term of ['das', 'die', 'eine', 'sich', 'kann', 'werden', 'haben', 'machen', 'ist', 'gewesen', 'wäre', 'muss', 'nicht']) {
  assert.ok(!germanPicks.includes(term), term);
}
const studied = picks(german, 'de', new Set([' BEWUSSTSEIN', 'GEGENSTA\u0308NDLICHKEIT ']));
assert.ok(!studied.includes('bewusstsein') && !studied.includes('gegenständlichkeit'));
assert.ok(!studied.includes('bewusstseins'));
assert.ok(picks(await collect('Ein Glas, zwei Gläser. Das Gras.'),'de',new Set(['gra'])).includes('gras'));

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

const reading=await rolldown({input:'src/core/reading-corpus.ts',plugins:[{
 name:'ranker',transform(code,id){if(id.endsWith('/reading-corpus.ts'))return code+"\nexport {rankReading} from './reading-picks';";}
}]});
const generated=await reading.generate({format:'esm'});await reading.close();
const {rankReading,collectReadingCorpus}=await import('data:text/javascript;base64,'+Buffer.from(generated.output[0].code).toString('base64'));

const fixtures=[
 ['fr','objection',[
  'Philosophie moderne · 41\nChapitre II\nUne objection à la théorie de la percep-\ntion concerne la conscience.',
  'Philosophie moderne · 42\nLes objections présupposent la liberté. L’objection suivante vise la con�science.',
 ]],
 ['en','lantern',[
  'Harbour Tales 11\r\nThe lantern appeared between the trees. The wind shook the win-\r\ndows.',
  '12 · Harbour Tales\nTwo lanterns flickered in the garden. A lantern hung above the gate.',
 ]],
 ['de','haus',[
  'Reisebericht 51\nVor dem Haus warteten Kinder.',
  'Reisebericht 52\nNeben den Häusern stand ein Haus.',
 ]],
];
for(const [language,term,paragraphs] of fixtures){
 const sections=paragraphs.map((text,i)=>({text,title:'Part '+i}));
 const corpus=await collectReadingCorpus(sections);
 const picks=rankReading(corpus,language);
 const top=picks[0];
 assert.equal(top.word,term);assert.equal(top.count,3);assert.equal(top.sections.size,2);
 assert.equal(top.forms.length,2);
 assert.equal(new Set(top.contexts.map(hit=>hit.section)).size,2);
 for(const hit of top.contexts){
  const quote=sections[hit.section].text.slice(hit.start,hit.end);
  assert.match(quote,/^(?:objections?|L’objection|lanterns?|Häusern|Haus)$/u);
 }
 const rejected=['philosophie','moderne','percep','tion','con','science','harbour','tales','win','dows','reisebericht'];
 assert.ok(!picks.some(p=>rejected.includes(p.word)));
 assert.ok(!readingPicks(corpus,language,new Set([term])).includes(top.index));
 console.log(language,picks.slice(0,4).map(p=>p.word+' × '+p.count).join(' · '));
}
const ambiguous=await collect('I saw the saw. The leaves fall. She leaves.');
ambiguous.words.find(r=>r.word==='leaves').lemmas=['leave','leaf'];
assert.ok(picks(ambiguous,'en',new Set(['leave'])).includes('leaves'));
const single=await collect('The fish swims. They swim.');
single.words.find(r=>r.word==='swims').lemmas=['swim'];
assert.equal(rankReading(single,'en').find(p=>p.word==='swim').count,2);

// Compare like-for-like original passages, one short philosophical article
// and one story in the same language. The two lists should be about different
// things even though the header and the layout are identical.
const passages=[
 ['Philosophie',[
   'Une objection révèle parfois ce que suppose un argument. Si la vérité dépend du jugement, comment un jugement peut-il être faux ? La question porte sur la différence entre le fait de croire et la vérité de la croyance. Aucun exemple ne suffit à lui seul pour résoudre cette difficulté.',
   'Les arguments en faveur de cette théorie laissent une objection sans réponse. La vérité d’un jugement ne dépend pas du nombre de personnes qui le partagent. Une théorie de la connaissance doit donc distinguer le jugement et ce qui le rend vrai. Cette distinction permet de préciser la question initiale.',
 ],['vérité','jugement','objection','argument','question']],
 ['Récit',[
   'La fenêtre donnait sur un jardin étroit. Au fond du jardin, une lanterne éclairait le chemin de la rivière. Une petite fille attendait son frère près de la maison. Elle portait sous son manteau deux lettres et la clé de la grille.',
   'Toutes les fenêtres de la maison étaient noires. La lanterne se balançait au vent. La petite fille longea la rivière puis tourna vers le jardin. Sous la première marche, elle trouva une lettre de son frère. Elle la lut à la lumière de la lanterne.',
 ],['jardin','lanterne','fenêtre','maison','rivière','lettre','frère','fille']],
];
for(const [genre,parts,expected] of passages){
 const sections=parts.map((body,i)=>({title:'Section '+i,text:'La revue du jeudi · '+(i+12)+'\n'+body}));
 const before=picks(await collectCoverage(sections),'fr',new Set(),12);
 const result=rankReading(await collectReadingCorpus(sections),'fr');
 const after=result.slice(0,5).map(p=>p.word);
 console.log(genre,before,'→',after);
 assert.ok(before.includes('revue'));
 assert.equal(after.length,5);
 assert.ok(after.every(word=>expected.includes(word)));
 assert.ok(!result.some(p=>['jeudi','revue'].includes(p.word)));
}
