import type { Mode } from './conjugation';

export const subjects: Record<string, number> = {
  je:0, j:0, tu:1, il:2, elle:2, on:2, nous:3, vous:4, ils:5, elles:5,
};
const reflexivePronouns: Record<string, number[]> = {
  me:[0], m:[0], te:[1], t:[1], se:[2,5], s:[2,5], nous:[3], vous:[4], toi:[1],
};
export interface VerbPhrase {
  verb: string;
  participle?: string;
  subject?: string;
  reflexive?: string;
  elisions: [prefix: string, follower: string][];
  inversion: boolean;
  gerund: boolean;
  tail: string;
  postObject: boolean;
  directObject?: string;
  imperatival: boolean;
  mode: Mode;
  subordinate: boolean;
  infinitiveNegation: boolean;
}
// Bounded grammar for a verbal group. It leaves unsupported material to the
// caller rather than trying to analyse a full sentence.
export function phrase(input: string): VerbPhrase | undefined {
  if (/'\s/u.test(input)) return;
  const questionMark = input.endsWith('?');
  const tokens = input.replace(/\s*\?$/u,'').split(/\s+|(?<=')/u).filter(Boolean);
  if (tokens.length === 1 && !input.includes('-')) return;
  let subject: string | undefined, reflexive: string | undefined;
  let gerund = false, tail = '', question = false, subordinate = false;
  let directObject: string | undefined;
  const elisions: VerbPhrase['elisions'] = [];
  function consume() {
    const raw = tokens.shift()!;
    elisions.push([raw, tokens[0]?.split('-')[0] || '']);
    return raw;
  }
  if (tokens[0] === 'est-ce') {
    question = true;
    tokens.shift();
    if (!['que',"qu'"].includes(tokens[0])) return;
    consume();
  } else if (tokens[0] === 'que' || tokens[0] === "qu'") {
    subordinate = true;
    consume();
  }
  if (tokens[0] === 'en' && tokens.length >= 2) { gerund = true; tokens.shift(); }
  if (Object.hasOwn(subjects,tokens[0]?.replace(/'$/,'') || '') && tokens.length > 1) {
    // nous/vous followed by an infinitive may be an object; require a finite form later.
    subject = consume().replace(/'$/,'');
  }
  if (question && (!subject || gerund)) return;
  const negative = tokens[0] === 'ne' || tokens[0] === "n'";
  const infinitiveNegation = negative && tokens[0] === 'ne' && tokens[1] === 'pas';
  if (infinitiveNegation) tokens.splice(0,2);
  else if (negative) consume();
  for (let count = 0; count < 4 && tokens.length > 1; count++) {
    const raw = tokens[0], clitic = raw.replace(/'$/,'');
    if (!/^(me|m|te|t|se|s|nous|vous|le|la|l|les|lui|leur|y|en)$/.test(clitic)) break;
    if (Object.hasOwn(reflexivePronouns,clitic)) {
      if (reflexive || directObject) return;
      // A different person can mark an object in a transitive clause. This
      // restricted analyser cannot establish that reading, so don't drop it.
      if (subject && !reflexivePronouns[clitic].includes(subjects[subject])) return;
      reflexive=raw;
    } else if (/^(le|la|l|les)$/.test(clitic)) {
      if (directObject) return;
      directObject=clitic;
    }
    consume();
  }
  let verb = tokens.shift();
  if (!verb) return;
  let inversion = false, imperatival = false;
  const inv = verb.match(/^(.+?)-(t-)?(je|tu|il|elle|on|nous|vous|ils|elles)$/);
  if (inv) {
    if (subject || subordinate || question || gerund || infinitiveNegation) return;
    const thirdSingular = /^(il|elle|on)$/.test(inv[3]);
    const requiresT = /[ea]$|vainc$/u.test(inv[1]);
    if (inv[2] && (!thirdSingular || !requiresT)) return;
    if (!inv[2] && thirdSingular && !/[td]$/.test(inv[1])) return;
    if (inv[3] === 'je' && /e$/.test(inv[1])) return;
    verb = inv[1]; subject=inv[3]; inversion=true;
  }
  const imp = verb.match(/^(.+?)-(toi|nous|vous)(?:-(y|en))?$/);
  if (imp && !subject && !reflexive && !negative && !gerund) {
    verb=imp[1]; reflexive=imp[2]; imperatival=true;
  }
  if (questionMark && !question && !inversion) return;
  if (negative && !infinitiveNegation && tokens.shift() !== 'pas') return;
  const postObject = tokens.slice(-2).join(' ')==='les mains';
  if (postObject) tokens.splice(-2);
  if (tokens.at(-1)==='compte') { tail='compte'; tokens.pop(); }
  if (tokens.length>1 || !/^[\p{L}-]+$/u.test(verb)) return;
  const mode = question || inversion ? 'question' : negative ? 'negative' : 'affirmative';
  return { verb, participle:tokens[0], subject, reflexive, elisions, inversion, gerund, tail, postObject, directObject,
    imperatival, mode, subordinate, infinitiveNegation };
}

export function acceptsPerson(group: VerbPhrase, index: number, mood: string, tense: string) {
  if (group.mode === 'question' && !['indicative','conditional'].includes(mood)) return false;
  if (group.subordinate && mood !== 'subjunctive') return false;
  if (group.infinitiveNegation && (group.subject || mood !== 'infinitive')) return false;
  if (group.mode === 'negative' && !group.infinitiveNegation && !group.subject &&
      mood !== 'imperative' && mood !== 'participle') return false;
  if (group.mode === 'negative' && !group.infinitiveNegation &&
      (mood === 'infinitive' || mood === 'participle' && tense !== 'present')) return false;
  if (group.gerund && (mood !== 'participle' || tense !== 'present')) return false;
  if (group.imperatival && mood !== 'imperative') return false;
  if (group.subject && (subjects[group.subject] !== index || mood === 'imperative')) return false;
  const clitic = group.reflexive?.replace(/'$/,'');
  if (!clitic) return true;
  if (index >= 0) return reflexivePronouns[clitic]?.includes(index) ?? false;
  return /^(s|se)$/.test(clitic) && (mood === 'infinitive' || mood === 'participle' && tense === 'present');
}
