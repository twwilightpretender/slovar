import type { GermanForm } from './de';

type NounGender = 'MASC' | 'FEM' | 'NEUT';

// Standard genders for common nouns with incorrect or missing UniMorph tags.
// The original gender guards each correction against changes in later packages.
// Leave records with unresolved homonyms such as Gehalt and Tor alone.
const genderCorrections = new Map<string, [original: string, corrected: NounGender]>([
  ['Ahnung', ['', 'FEM']],
  ['Antwort', ['', 'FEM']],
  ['Berg', ['', 'MASC']],
  ['Buch', ['', 'NEUT']],
  ['Dach', ['MASC', 'NEUT']],
  ['Empfehlung', ['', 'FEM']],
  ['Essen', ['', 'NEUT']],
  ['Fabrik', ['', 'FEM']],
  ['Fahrt', ['', 'FEM']],
  ['Form', ['', 'FEM']],
  ['Foto', ['MASC', 'NEUT']],
  ['Freundschaft', ['', 'FEM']],
  ['Gefahr', ['', 'FEM']],
  ['Gegend', ['', 'FEM']],
  ['Hand', ['FEM+NEUT', 'FEM']],
  ['Heimat', ['', 'FEM']],
  ['Hoffnung', ['', 'FEM']],
  ['Kamera', ['', 'FEM']],
  ['Kleidung', ['', 'FEM']],
  ['Kuchen', ['', 'MASC']],
  ['Kultur', ['', 'FEM']],
  ['Lösung', ['', 'FEM']],
  ['Mauer', ['', 'FEM']],
  ['Mittag', ['NEUT', 'MASC']],
  ['Mitte', ['', 'FEM']],
  ['Morgen', ['NEUT', 'MASC']],
  ['Mund', ['FEM', 'MASC']],
  ['Notiz', ['', 'FEM']],
  ['Ordnung', ['', 'FEM']],
  ['Pfund', ['', 'NEUT']],
  ['Polizei', ['', 'FEM']],
  ['Salat', ['FEM+NEUT', 'MASC']],
  ['Schrift', ['', 'FEM']],
  ['Tee', ['NEUT', 'MASC']],
  ['Trauer', ['MASC', 'FEM']],
  ['Welt', ['', 'FEM']],
  ['Wiese', ['', 'FEM']],
  ['Wissenschaft', ['', 'FEM']],
  ['Zahl', ['', 'FEM']],
  ['Zeit', ['MASC', 'FEM']],
  ['Zutat', ['', 'FEM']],
]);

export function correctNounGender(lemma: string, source: string, gender: string, forms: GermanForm[]) {
  const correction = source === 'U' ? genderCorrections.get(lemma) : undefined;
  if (!correction || gender !== correction[0]) return gender;

  const [original, corrected] = correction;
  for (const [, tags] of forms) {
    const genderIndex = original ? tags.indexOf(original) : -1;
    if (genderIndex === -1) tags.splice(1, 0, corrected);
    else tags[genderIndex] = corrected;
  }
  return corrected;
}
