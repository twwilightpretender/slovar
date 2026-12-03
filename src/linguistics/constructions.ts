import type { Entry, LexicalEvidence } from './fr';
import { lefffSource, nominalObject, predicate } from './valency';

export interface Frame {
  title: string;
  source: string;
  evidenceIds?: string[];
  auxiliary: 'avoir' | 'être';
  agreement: 'subject' | 'none' | 'shared';
  reflexive?: boolean;
  directObject?: boolean;
  object?: [gender: string, number: string];
  tail?: string;
  impersonal?: boolean;
  pluralOnly?: boolean;
  initialH?: boolean;
  tags?: string[];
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

export function elision(word: string, lemma: string, initialH?: boolean): boolean | undefined {
  if (/^y(?:$|['’])/i.test(word)) return true;
  if (/^[aeiouœæ]/i.test(word.normalize('NFD'))) return true;
  if (!/^h/i.test(word)) return false;
  const h: Record<string, boolean> = { habiller: true, habituer: true, honorer: true, haïr: false };
  return initialH ?? h[lemma];
}
export function reflexiveLemma(lemma: string, initialH?: boolean) {
  const joins = elision(lemma, lemma, initialH);
  return (joins === undefined ? 'se / s’ · ' : joins ? 's’' : 'se ')+lemma;
}

const grammaticalSource = 'https://www.grammalecte.net/';
const reflexiveSource = 'https://usito.usherbrooke.ca/articles/th%C3%A9matiques/contant_1';
const bareTags = (tags: string[]) => tags.filter(tag => !['p','r'].includes(tag[6]));
const auxTags = (tags: string[], aux: 'être' | 'avoir') => tags.filter(tag => tag[aux === 'être' ? 8 : 9] === aux[0].normalize('NFD')[0]);
const ids = (rows: {id:string}[]) => [...new Set(rows.map(row => row.id))];
const reflexiveSlot = (role: string, row: ReturnType<typeof predicate>) => row.slots.some(slot =>
  slot.role === role && slot.forms.some(code => /^ser(?:éfl|éc)(?:__\w+)?$/.test(code)));

export function reflexiveUses(lemma: string, {tags, rows = []}: LexicalEvidence) {
  const lexical = rows.map(predicate);
  return {
    available:Object.hasOwn(reflexives, lemma) || tags.some(tag => ['p','q','r'].includes(tag[6])) ||
      lexical.some(row => row.pronominal || row.middle || reflexiveSlot('Obj', row) || reflexiveSlot('Objà', row)),
    default:tags.some(tag => ['p','r'].includes(tag[6])) && !bareTags(tags).length,
    pluralOnly:tags.length > 0 && tags.every(tag => tag[6] === 'r'),
    impersonal:lexical.some(row => row.pronominal && row.impersonal) &&
      !lexical.some(row => row.pronominal && !row.impersonal),
  };
}

export function constructions(entry: Entry, data: LexicalEvidence, reflexive: boolean, tail = ''): Frame[] {
  const lemma = entry[0][0];
  const {tags, lefff, rows = [], initialH} = data;
  const lexical = rows.map(predicate);
  const result: Frame[] = [];
  if (reflexive) {
    const known = reflexives[lemma];
    const uses = reflexiveUses(lemma,data);
    if (!uses.available) return result;
    const add = (frame: Pick<Frame,'title'|'agreement'|'source'> & Partial<Frame>) => result.push({
      auxiliary:'être', reflexive:true, initialH, pluralOnly:uses.pluralOnly, ...frame,
    });
    if (tail === 'compte' && lemma === 'rendre' && known) {
      add({title:'se rendre compte · participe invariable', agreement:'none', source:known[1], tail});
      return result;
    }
    if (known && !tail && lemma !== 'rendre') {
      const [role, source] = known;
      add({
        title:role === 'indirect' ? 'se = complément indirect' : role === 'direct' ? 'se = complément direct' : 'accord avec le sujet',
        agreement:role === 'indirect' ? 'none' : 'subject', source,
      });
    }
    if (lemma === 'laver' && (!tail || tail === 'les mains')) add({
      title:'se laver les mains · se = complément indirect',
      agreement:'none', directObject:true, source:reflexiveSource, tail:'les mains',
    });
    if (result.length || tail) return result;

    const direct = lexical.filter(row => reflexiveSlot('Obj',row));
    const indirect = lexical.filter(row => reflexiveSlot('Objà',row) || reflexiveSlot('Objde',row));
    const middle = lexical.filter(row => row.middle && !row.impersonal && !nominalObject(row));
    if (direct.length || middle.length) add({
      title:direct.length ? 'Si se est COD · accord avec le sujet' : 'Emploi pronominal moyen · accord avec le sujet',
      agreement:'subject', source:lefffSource, evidenceIds:ids([...direct,...middle]),
    });
    if (indirect.length) add({
      title:'Si se est COI · sans COD antéposé',
      agreement:'none', directObject:indirect.some(nominalObject), source:lefffSource, evidenceIds:ids(indirect),
    });
    const lexicalPronominal = lexical.filter(row => row.pronominal && row.flags.has('@être'));
    const onlyLexical = tags.length > 0 && tags.every(tag => tag[6] === 'p') &&
      lexicalPronominal.length > 0 && lexicalPronominal.every(row =>
        !row.impersonal && !row.slots.some(slot=>slot.role==='Obj'));
    if (onlyLexical && !result.some(frame=>frame.agreement==='subject')) add({
      title:'Pronominal essentiel · accord avec le sujet',
      agreement:'subject', source:lefffSource, evidenceIds:ids(lexicalPronominal), tags,
    });
    const gramPronominal = auxTags(tags.filter(tag => ['p','r'].includes(tag[6])), 'être');
    if (lexicalPronominal.length || gramPronominal.length) {
      const impersonal = uses.impersonal;
      // The unmarked participle is common to both agreement rules only in
      // masculine singular. Unknown lexicalized senses stay conditional.
      if (!result.length || lexicalPronominal.length && !uses.default) add({
        title:impersonal ? 'Emploi pronominal impersonnel' : 'Emploi pronominal lexical · accord à vérifier',
        agreement:impersonal ? 'none' : 'shared', impersonal,
        source:lexicalPronominal.length ? lefffSource : grammaticalSource,
        tags:gramPronominal, evidenceIds:ids(lexicalPronominal),
      });
    }
    return result;
  }

  const plain = bareTags(tags);
  if (tags.length && !plain.length) return result;
  const motion = Object.hasOwn(transitive,lemma) ? transitive[lemma] : undefined;
  const active = lexical.filter(row => row.head === lemma && !row.pronominal && !row.middle && !row.lightVerb);
  const explicit = active.filter(row => row.flags.has('@être') && !nominalObject(row));
  const have = auxTags(plain,'avoir');
  const be = auxTags(plain,'être');
  const direct = active.filter(row => !row.impersonal && nominalObject(row) && !row.flags.has('@être'));
  const impersonal = entry[0][3] === 'impersonnel' || lemma === 'falloir';
  const inferred = direct.length > 0 && (!be.length || !!have.length || !!motion);
  if (motion || have.length || inferred) result.push({
    title:motion || !have.length ? 'Emploi transitif · avoir' : 'Avec avoir · sans COD antéposé',
    auxiliary:'avoir', agreement:'none',
    directObject:!impersonal && (!!motion || inferred || have.some(tag => tag[4] === 't')),
    source:motion || (have.length ? grammaticalSource : lefffSource),
    tags:have, evidenceIds:ids(direct),
  });
  const legacyIds = lefff.filter(([, , auxiliary, direct]) => auxiliary === 'être' && !direct).map(([id])=>id);
  const verified = (explicit.length || legacyIds.length) && Object.hasOwn(verifiedLefff,lemma) ? verifiedLefff[lemma] : undefined;
  // The isolated Lefff être entry for courir conflicts with Grammalecte
  // and shares a frame with accourir. Keep it visible in lexical evidence.
  const supported = lemma === 'courir' ? [] : explicit;
  const personal = supported.filter(row => !row.impersonal);
  if (motion || verified || be.length || personal.length) result.push({
    title:motion ? 'Déplacement intransitif · être' : verified?.[0] ||
      (have.length && !be.length ? 'Avec être · dans les cadres Lefff indiqués' : 'Avec être · accord avec le sujet'),
    auxiliary:'être', agreement:'subject', evidenceIds:ids(personal).concat(verified && !rows.length ? legacyIds : []),
    tags:be, source:motion || verified?.[1] || (be.length ? grammaticalSource : lefffSource),
  });
  const impersonalFrames = supported.filter(row => row.impersonal);
  if (impersonalFrames.length && !result.some(frame => frame.auxiliary === 'être' && impersonal)) result.push({
    title:'Emploi impersonnel · être', auxiliary:'être', agreement:'none', impersonal:true,
    source:lefffSource, evidenceIds:ids(impersonalFrames),
  });
  // A pinned ordinary fr-conj-1 page without overrides uses avoir.
  if (!result.length && !tags.length && !rows.length && !lefff.length &&
      !impersonal && entry[0][3]!=='défectif' && Number.isSafeInteger(data.wikiConjugation?.revid)) {
    result.push({title:'Avec avoir · conjugaison Wiktionnaire',auxiliary:'avoir',agreement:'none',
      directObject:false,source:'https://fr.wiktionary.org/?oldid='+data.wikiConjugation!.revid});
  }
  // A non-passive avoir construction in the annotated corpus supports an
  // active usage. Do not override contradictory or pronominal lexical evidence.
  if (!result.length && !tags.length && !rows.length && !lefff.length &&
      !impersonal && entry[0][3]!=='défectif' && (data.corpusAvoir ?? 0)>=2) {
    result.push({title:'Avec avoir · attestations UD French GSD ('+data.corpusAvoir+')',
      auxiliary:'avoir',agreement:'none',directObject:false,
      source:'https://universaldependencies.org/treebanks/fr_gsd/'});
  }
  // A positive transitive category membership supports avoir for that use
  // (not a universal rule for the lemma). Only use this fallback when older
  // lexical evidence is absent. Do not infer direct objects or reflexive agreement.
  if (!result.length && !tags.length && !rows.length && !lefff.length &&
      !impersonal && entry[0][3]!=='défectif' && Number.isSafeInteger(data.wiktionary)) {
    result.push({
      title:'Emploi transitif · avoir (Wiktionnaire)',
      auxiliary:'avoir', agreement:'none', directObject:false,
      source:'https://fr.wiktionary.org/?curid='+data.wiktionary,
    });
  }
  return result;
}
