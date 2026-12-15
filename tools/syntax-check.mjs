import assert from 'node:assert/strict';
import {syntax} from '../src/core/lexicon/syntax.ts';

const kinds = ['government', 'preposition', 'article', 'construction'];
const sentences = new Set();
const russian = /[а-яё]/iu;

assert.equal(syntax.length, 16);
for (const language of ['fr', 'de']) {
  const lessons = syntax.filter(lesson => lesson.language === language);
  assert.deepEqual(lessons.map(lesson => lesson.key), ['75', '76', '77', '78', '79', '80', '81', '82']);
  for (const {key, title, level, kind, rows} of lessons) {
    const lesson = language + key;
    assert.equal(kind, kinds[Math.floor((Number(key) - 75) / 2)], lesson);
    assert.ok([1, 2, 3].includes(level), lesson);
    assert.match(title, russian, lesson);
    assert.equal(rows.length, 12, lesson);

    for (const [index, row] of rows.entries()) {
      const id = lesson + '/' + (index + 1);
      assert.equal(row.length, 3, id);
      for (const field of row) {
        assert.equal(field, field.trim().normalize('NFC'), id);
        assert.doesNotMatch(field, /[\r\n\t]| {2}/, id);
      }
      const [front, answer, explanation] = row;
      const parts = front.split(' · ');
      assert.equal(parts.length, 2, id);
      const [sentence, hint] = parts;
      assert.doesNotMatch(sentence, russian, id);
      assert.match(hint, russian, id);
      assert.match(sentence, /(?:^| )___(?=[ .,?!])/, id);
      assert.equal(front.replace('___', '').includes('_'), false, id);
      assert.match(answer, /^\p{Script=Latin}+$/u, id);
      const initial = hint.match(/на ([a-z])(?:,|$)/i);
      if (initial) assert.equal(answer[0], initial[1], id);
      const length = hint.match(/(\d+) букв/);
      if (length) assert.equal(answer.length, Number(length[1]), id);
      const startsSentence = /(?:^|[.?!] )___/.test(sentence);
      assert.equal(/^\p{Lu}/u.test(answer), startsSentence, id);
      assert.ok(!sentences.has(sentence), id + ' duplicate prompt');
      sentences.add(sentence);

      // The final quotation is the translation. A rule can contain shorter quotations.
      const quote = explanation.lastIndexOf('«');
      assert.ok(quote > 0, id);
      assert.match(explanation.slice(0, quote), russian, id);
      assert.match(explanation.slice(quote), /^«.*[а-яё].*»[.!?]?$/iu, id);
      assert.doesNotMatch(explanation, /___/, id);
    }
  }
}

// Check contrasting forms whose position also determines the saved card ID.
function verifyAnswers(lesson, start, expected) {
  const {rows} = syntax.find(({language, key}) => language + key === lesson);
  assert.deepEqual(rows.slice(start, start + expected.length).map(row => row[1]), expected, lesson);
}

verifyAnswers('fr76', 0, ['de', 'à']);
verifyAnswers('fr77', 0, ['depuis', 'dans', 'en']);
verifyAnswers('fr80', 6, ['des', 'de', 'du', 'des']);
verifyAnswers('fr82', 0, ['sache', 'sait', 'soit', 'est']);
verifyAnswers('de75', 0, ['ihm', 'mich', 'ihr', 'ihn']);
verifyAnswers('de77', 0, ['seit', 'in', 'vor']);
verifyAnswers('de79', 0, ['Der', 'den', 'dem', 'des']);
verifyAnswers('de81', 0, ['der', 'den', 'dem', 'dessen']);

console.log(`Syntax exercises checked: ${syntax.length} lessons, ${sentences.size} prompts`);
