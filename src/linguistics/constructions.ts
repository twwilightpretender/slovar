import type { Entry, LexicalEvidence } from './fr';

export interface Frame {
  title: string;
  source: string;
  evidenceIds?: string[];
  auxiliary: 'avoir' | 'être';
  agreement: 'subject' | 'none';
  reflexive?: boolean;
  directObject?: boolean;
  object?: [gender: string, number: string];
  tail?: string;
}

const academy = 'https://www.dictionnaire-academie.fr/conjuguer/';
const transitive: Record<string, string> = {
  sortir: academy+'A9S2177', descendre: academy+'A9D1797', passer: academy+'A9P0853',
  monter: 'https://dictionnaire-academie.fr/article/A9M2749',
  rentrer: 'https://www.dictionnaire-academie.fr/article/A9R1786',
};
// Lefff records a lexical sense, not a normative rule for all uses.
const verifiedLefff: Record<string, [label: string, url: string]> = {
  accourir: ['Emploi intransitif · variante avec être', academy+'A9A0306'],
  paraître: ['Publication · résultat · être', 'https://www.dictionnaire-academie.fr/article/A9P0487'],
};
const reflexives: Record<string, [role: 'subject' | 'direct' | 'indirect', source: string]> = {
  clore: ['subject',academy+'A9C2658'],
  habiller: ['direct','https://www.larousse.fr/fr/conjugaison/francais/s%27habiller/5247'],
  habituer: ['direct','https://www.larousse.fr/dictionnaires/francais/habituer/38788'],
  honorer: ['direct','https://www.larousse.fr/fr/conjugaison/francais/s%27honorer/5332'],
  haïr: ['direct',academy+'A9H0071'],
  avérer: ['subject','https://www.larousse.fr/conjugaison/francais/s%27av%C3%A9rer/734'],
  voir: ['direct','https://usito.usherbrooke.ca/articles/th%C3%A9matiques/contant_1'],
  parler: ['indirect','https://usito.usherbrooke.ca/articles/th%C3%A9matiques/contant_1'],
  laver: ['direct','https://usito.usherbrooke.ca/articles/th%C3%A9matiques/contant_1'],
  rendre: ['indirect','https://vitrinelinguistique.oqlf.gouv.qc.ca/23436/la-grammaire/le-verbe/accord-du-participe-passe/cas-particuliers-daccord-du-participe-passe/invariabilite-du-participe-passe-de-se-rendre-compte'],
  plaire: ['indirect','https://www.larousse.fr/conjugaison/francais/se_plaire/6833'],
  souvenir: ['subject','https://www.larousse.fr/dictionnaires/francais/souvenir/73991'],
  enfuir: ['subject','https://www.larousse.fr/dictionnaires/francais/s_enfuir/29498'],
};

export function elision(word: string, lemma: string): boolean | undefined {
  if (word === 'y') return true;
  if (/^[aeiouœæ]/i.test(word.normalize('NFD'))) return true;
  if (!/^h/i.test(word)) return false;
  const h: Record<string, boolean> = { habiller: true, habituer: true, honorer: true, haïr: false };
  return h[lemma];
}
export function reflexiveLemma(lemma: string) {
  return elision(lemma, lemma) ? 's’'+lemma : 'se '+lemma;
}

export function constructions(entry: Entry, {tags, lefff}: LexicalEvidence, reflexive: boolean, tail = ''): Frame[] {
  const lemma = entry[0][0];
  const result: Frame[] = [];
  if (reflexive) {
    const known = reflexives[lemma];
    if (!known || (lemma === 'rendre' && tail !== 'compte')) return result;
    const [role, source] = known;
    result.push({
      title: role === 'indirect' ? 'se = complément indirect' : role === 'direct' ? 'se = complément direct' : 'accord avec le sujet',
      auxiliary: 'être', agreement: role === 'indirect' ? 'none' : 'subject', reflexive: true, tail, source,
    });
    if (lemma === 'laver') result.push({
      title: 'se laver quelque chose · se = complément indirect',
      auxiliary: 'être', agreement: 'none', reflexive: true, directObject: true, source,
    });
    return result;
  }

  const tag = tags.length === 1 ? tags[0] : undefined;
  const motion = Object.hasOwn(transitive, lemma) ? transitive[lemma] : undefined;
  if (tag?.[6] === 'p') return result;
  const grammaticalSource = 'https://www.grammalecte.net/';
  if (motion || tag?.[9] === 'a') result.push({
    title: motion ? 'Emploi transitif · avoir' : 'Avec avoir · sans COD antéposé',
    auxiliary: 'avoir', agreement: 'none', directObject: !!motion || tag?.[4] === 't',
    source: motion || grammaticalSource,
  });
  const explicit = lefff.filter(([, , auxiliary, direct]) => auxiliary === 'être' && !direct);
  const verified = explicit.length && Object.hasOwn(verifiedLefff,lemma) ? verifiedLefff[lemma] : undefined;
  if (motion || verified || tag?.[8] === 'e') result.push({
    title: motion ? 'Déplacement intransitif · être' : verified?.[0] || 'Avec être · accord avec le sujet',
    auxiliary: 'être', agreement: 'subject', evidenceIds:explicit.map(([id])=>id),
    source: motion || verified?.[1] || grammaticalSource,
  });
  return result;
}
