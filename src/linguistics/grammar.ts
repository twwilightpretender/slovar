import type { Entry } from './fr';

export function person(form: string[]) {
  const index = ['firstPerson', 'secondPerson', 'thirdPerson'].indexOf(form[6]);
  if (index < 0 || !['singular','plural'].includes(form[2])) return -1;
  return index + (form[2] === 'plural' ? 3 : 0);
}

export const compoundNames: Record<string, string> = {
  'indicative:present':'Indicatif · passé composé', 'indicative:imperfect':'Indicatif · plus-que-parfait',
  'indicative:simplePast':'Indicatif · passé antérieur', 'indicative:future':'Indicatif · futur antérieur',
  'subjunctive:present':'Subjonctif · passé', 'subjunctive:imperfect':'Subjonctif · plus-que-parfait',
  'conditional:present':'Conditionnel · passé', 'imperative:present':'Impératif · passé',
  'infinitive:-':'Infinitif passé', 'participle:present':'Participe composé',
};

export function compoundSlot(entry: Entry, form: string[]) {
  const index = person(form);
  if (entry[0][3] === 'impersonnel' || entry[0][0] === 'falloir') {
    return index === 2 || form[3] === 'infinitive';
  }
  // The Académie attests compound persons absent from the simple paradigms.
  if (['clore','frire'].includes(entry[0][0])) return form[3] !== 'imperative' || entry[0][0] === 'frire';
  return index < 0 || entry[1].some(row => row[3] === form[3] && person(row) === index);
}

export function normative(entry: Entry, form: string[]) {
  const lemma = entry[0][0], mood = form[3], tense = form[5], index = person(form);
  if (lemma === 'frire') {
    if (mood === 'subjunctive') return false;
    if (mood === 'indicative') return tense === 'future' || (tense === 'present' && index >= 0 && index < 3);
    if (mood === 'imperative') return index === 1;
    if (mood === 'participle' && tense === 'present') return form[0] === 'friant';
  }
  if (lemma === 'clore') {
    if (mood === 'indicative') return tense === 'present' && index >= 0 && index < 3;
    if (mood === 'subjunctive' || mood === 'imperative') return false;
    if (mood === 'participle' && tense === 'present') return false;
  }
  return true;
}
import type { Frame } from './constructions';

export function acceptsParticiple(frame: Frame, form: string[], number: string) {
  const gender = form[4];
  const count = form[2];
  if (frame.object) return gender === frame.object[0] && (count === frame.object[1] || count === 'invariable');
  if (frame.agreement === 'none') return ['masculine','invariable'].includes(gender) && ['singular','invariable'].includes(count);
  return number === '-' || count === number || count === 'invariable';
}
