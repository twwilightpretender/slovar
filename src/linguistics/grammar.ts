import type { Entry } from './fr';
import type { Frame } from './constructions';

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

export function compoundSlot(entry: Entry, form: string[], frame?: Frame) {
  const index = person(form);
  if (frame?.impersonal || entry[0][3] === 'impersonnel' || entry[0][0] === 'falloir') {
    return index === 2 && form[3] !== 'imperative' || form[3] === 'infinitive';
  }
  if (frame?.pluralOnly && index >= 0 && index < 3) return false;
  // Both Académie paradigms have all three past imperative persons, despite
  // having only the second person singular in the present imperative.
  if (['clore','frire'].includes(entry[0][0])) return true;
  return index < 0 || entry[1].some(row => row[3] === form[3] && person(row) === index);
}

export type Usage = 'standard' | 'rare' | 'historical' | 'unconfirmed';

export function formUsage(entry: Entry, form: string[]): Usage {
  const lemma = entry[0][0], mood = form[3], tense = form[5], index = person(form);
  if (lemma === 'frire') {
    // Historical forms documented by the Tableaux de conjugaison de
    // l'ancien français, entry 119. The modern Académie table has friant.
    if (mood === 'participle' && tense === 'present') {
      if (form[0] === 'frisant') return 'historical';
      return form[0] === 'friant' ? 'standard' : 'unconfirmed';
    }
    if (mood === 'indicative' && tense === 'present' && form[0] === 'frisent') return 'historical';
    if (mood === 'subjunctive' && tense === 'present' && index === 2 && form[0] === 'frise') return 'historical';
    if (mood === 'subjunctive') return 'unconfirmed';
    if (mood === 'indicative') {
      return tense === 'future' || (tense === 'present' && index >= 0 && index < 3) ? 'standard' : 'unconfirmed';
    }
    if (mood === 'imperative') return index === 1 ? 'standard' : 'unconfirmed';
  }
  if (lemma === 'clore') {
    if (mood === 'imperative') return index === 1 ? 'standard' : 'unconfirmed';
    if (mood === 'indicative' && tense === 'present' && index >= 0 && index < 3) return 'standard';
    // The TLFi explicitly records these forms as rare. The Académie's
    // current table omits them, so flag them in both readings and tables.
    if (mood === 'indicative' && (tense === 'future' || (tense === 'present' && index === 5)) ||
        mood === 'conditional' && tense === 'present' || mood === 'subjunctive' && tense === 'present' ||
        mood === 'participle' && tense === 'present') return 'rare';
    if (mood === 'indicative' || mood === 'subjunctive') return 'unconfirmed';
  }
  return 'standard';
}

export const usageLabel: Record<Usage, string> = {
  standard: '',
  rare: 'редкая форма · TLFi',
  historical: 'историческая форма',
  unconfirmed: 'форма из Morphalou · современное употребление не подтверждено',
};

// Académie 9e, A9F1701. The underlying Morphalou record remains unchanged.
export const friant = ['friant', '', '-', 'participle', '-', 'present', '-', '', 'Académie française 9e'];

export function acceptsParticiple(frame: Frame, form: string[], number: string) {
  const gender = form[4];
  const count = form[2];
  if (frame.object) return [frame.object[0], 'invariable'].includes(gender) && (count === frame.object[1] || count === 'invariable');
  if (frame.agreement === 'shared' && number === 'plural') return gender === 'invariable' && count === 'invariable';
  if (frame.agreement === 'shared' && frame.pluralOnly) return gender === 'invariable' && count === 'invariable';
  if (frame.agreement === 'shared') return ['masculine','invariable'].includes(gender) && ['singular','invariable'].includes(count);
  if (frame.agreement === 'none') return ['masculine','invariable'].includes(gender) && ['singular','invariable'].includes(count);
  return number === '-' || count === number || count === 'invariable';
}
