import { constructions, elision, type Frame } from './constructions';
import { acceptsParticiple, compoundNames, compoundSlot, person, friant } from './grammar';
import { phrase, acceptsPerson, type VerbPhrase } from './phrase';
import { activeRelease, readPart } from './package';
export type Entry = [string[], string[][]];
type Release = NonNullable<Awaited<ReturnType<typeof activeRelease>>>;
async function requireRelease() {
  const release = await activeRelease();
  if (!release) throw Error('Подключите французский пакет');
  return release;
}
async function shard<T>(release: Release, name: string): Promise<T> {
  const response = await readPart(release, name + '.gz');
  if (!response?.body) throw Error('Часть пакета недоступна');
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
}
const exact = (s: string) => s.normalize('NFC').toLowerCase().replace(/’/g,"'");
const fold = (s: string) => exact(s).normalize('NFD').replace(/\p{M}/gu,'');
export interface CompoundMatch {
  auxiliary: 'avoir' | 'être';
  form: string[];
  participle: string;
  reflexive: boolean;
  object?: Frame['object'];
  label: string;
}
export interface Analysis {
  entry: Entry; matches: string[][]; approximate: boolean; prefix: string;
  reflexive?: boolean; tail?: string; compound?: CompoundMatch[];
}
async function lookup(release: Release, word: string, prefix = ''): Promise<Analysis[]> {
  const term = fold(word);
  let hash = 0;
  for (const ch of term) hash = (31 * hash + ch.codePointAt(0)!) % 64;
  const index = (await shard<Record<string,number[]>>(release, 'forms-' + hash));
  const ids = Object.hasOwn(index, term) ? [...index[term]] : [];
  // The Académie attests friant, missing from the pinned Morphalou index.
  if (term === 'friant' && !ids.includes(28380)) ids.push(28380);
  const results: Analysis[] = [];
  for (const bucket of new Set(ids.map(id => id % 64))) {
    const entries = await shard<Record<string,Entry>>(release, 'entries-' + bucket);
    for (const id of ids.filter(i => i % 64 === bucket)) {
      const entry: Entry = id === 28380 && !entries[id][1].some(form => form[0] === friant[0])
        ? [entries[id][0], [...entries[id][1], friant]] : entries[id];
      const forms = entry[1].filter(f => fold(f[0]) === term);
      const precise = forms.filter(f => exact(f[0]) === exact(word));
      results.push({entry, matches: precise.length ? precise : forms, approximate: !precise.length && exact(entry[0][0]) !== exact(word), prefix});
    }
  }
  const sameReading = (a: string[], b: string[]) =>
    a[0] === b[0] && a.slice(2,7).every((feature,index) => feature === b[index+2]);
  return results.filter(result => {
    const variant = result.entry[0][6].match(/variante du lemme #(\d+)/u);
    if (!variant) return true;
    const target = results.find(item => item.entry[0][1] === variant[1] && item.entry[0][0] === result.entry[0][0]);
    return !target || !result.matches.every(form => target.matches.some(other => sameReading(form,other)));
  }).sort((a,b) => Number(a.approximate)-Number(b.approximate));
}
function best(results: Analysis[]) {
  return results.some(result => !result.approximate) ? results.filter(result => !result.approximate) : results;
}

function validElisions(group: VerbPhrase, lemma: string) {
  const short = ["j'", "qu'", "m'", "t'", "s'", "l'"];
  const full = ['je','que','me','te','se','le','la'];
  return group.elisions.every(([prefix,follower]) => {
    if (prefix.endsWith("'")) return short.includes(prefix) && elision(follower,lemma) === true;
    if (full.includes(prefix)) return elision(follower,lemma) === false;
    return true;
  });
}

export async function analyse(text: string): Promise<Analysis[]> {
  const release = await requireRelease();
  const word = text.trim();
  const whole = best(await lookup(release, word));
  if (whole.some(result => !result.approximate && (result.entry[0][2] === 'Verbe' || !word.includes(' ')))) return whole;
  const normalized = exact(word);
  const group = phrase(normalized);
  if (!group) {
    const elided = normalized.match(/^(?:[cdl]|qu)'(.+)$/);
    return elided && !whole.length && !/\s/.test(elided[1])
      ? best(await lookup(release, elided[1], word)).filter(result => elision(elided[1],result.entry[0][0]) === true)
      : whole;
  }
  const verbResults = best(await lookup(release, group.verb, word)).filter(result => result.entry[0][2] === 'Verbe');
  if (!group.participle) {
    const output: Analysis[] = [];
    for (const result of verbResults) {
      const lemma = result.entry[0][0];
      if (!validElisions(group,lemma)) continue;
      if (group.postObject || (group.tail && !(lemma === 'rendre' && group.reflexive))) continue;
      const data = await evidence(release, lemma);
      const reflexive = !!group.reflexive;
      if (group.directObject && !constructions(result.entry, data, reflexive, group.tail).some(frame => frame.directObject)) continue;
      if (reflexive && !data.tags.some(tag => ['p','q','r','u','v','e'].includes(tag[6])) &&
          !constructions(result.entry, data, true, group.tail).length) continue;
      const matches = result.matches.filter(f => acceptsPerson(group, person(f), f[3], f[5]));
      if (matches.length) output.push({...result, matches, reflexive, tail: group.tail});
    }
    return output.length ? output : whole;
  }
  const auxiliaryResults = verbResults.filter(r => ['avoir','être'].includes(r.entry[0][0]));
  if (!auxiliaryResults.length) return whole;
  const participles = best(await lookup(release, group.participle, word));
  const output: Analysis[] = [];
  for (const result of participles) {
    const lemma = result.entry[0][0];
    if (result.entry[0][2] !== 'Verbe' || (group.tail && !(lemma === 'rendre' && group.reflexive))) continue;
    const data = await evidence(release, lemma);
    const reflexive = !!group.reflexive;
    if (group.postObject && !(lemma === 'laver' && reflexive)) continue;
    const frames = constructions(result.entry, data, reflexive, group.tail).filter(frame => !group.postObject || frame.directObject);
    const compound = new Map<string, CompoundMatch>();
    for (const aux of auxiliaryResults) {
      for (const form of aux.matches) {
        const label = compoundNames[form[3]+':'+form[5]];
        if (!label || !acceptsPerson(group,person(form),form[3],form[5]) || !compoundSlot(result.entry,form)) continue;
        if (!validElisions(group,aux.entry[0][0])) continue;
        for (const frame of frames.filter(frame => frame.auxiliary === aux.entry[0][0])) {
          for (const part of result.matches) {
            if (part[3] !== 'participle' || part[5] !== 'past') continue;
            const subjectGender = /^(elle|elles)$/.test(group.subject || '') ? 'feminine'
              : /^(il|ils)$/.test(group.subject || '') ? 'masculine' : undefined;
            if (frame.agreement === 'subject' && subjectGender &&
                ![subjectGender, 'invariable'].includes(part[4])) continue;
            if (group.directObject && !frame.directObject) continue;
            const object = group.directObject;
            let agreement: Frame['object'];
            if (object) {
              const number = object === 'les' ? 'plural' : 'singular';
              const gender = object === 'le' ? 'masculine' : object === 'la' ? 'feminine' : part[4];
              agreement = [gender,number];
              if (!acceptsParticiple({...frame,object:agreement},part,form[2])) continue;
            } else if (!acceptsParticiple(frame,part,form[2])) continue;
            const title = group.gerund ? 'Gérondif passé' : label;
            const match = {auxiliary:frame.auxiliary, form, participle:part[0], reflexive, object:agreement, label:title};
            const key=[title,form[0],form[6],form[2],part[0]].join('|');
            compound.set(key,match);
            if(form[3]==='subjunctive' && form[5]==='imperfect' && !normalized.startsWith('que ') && !normalized.startsWith("qu'")){
              compound.set(key+'|literary',{...match,label:'Conditionnel · passé deuxième forme (littéraire)'});
            }
          }
        }
      }
    }
    if (compound.size) output.push({...result, matches:[], compound:[...compound.values()], reflexive, tail:group.tail,
      approximate:result.approximate || auxiliaryResults.every(a => a.approximate)});
  }
  return output.length ? output : whole;
}
export type Evidence = [id: string, paradigm: string, auxiliary: 'avoir' | 'être', directObject: boolean, arguments: string];
export interface LexicalEvidence { tags: string[]; lefff: Evidence[] }
let data: { version: string; frames: Promise<Record<string, string[]>>; lefff: Promise<{records: Record<string, Evidence[]>}> } | undefined;
async function evidence(release: Release, lemma: string): Promise<LexicalEvidence> {
  const version = release.files['frames.json'] + (release.files['lefff.json'] || '');
  if (data?.version !== version) {
    const read = async (name: string) => (await readPart(release, name))?.json();
    data = { version, frames: read('frames.json'), lefff: read('lefff.json').then(x => x || { records: {} }) };
  }
  try {
    const [frames, lefff] = await Promise.all([data.frames, data.lefff]);
    return { tags: Object.hasOwn(frames, lemma) ? frames[lemma] : [], lefff: lefff.records[lemma] || [] };
  } catch (error) {
    if (data?.version === version) data = undefined;
    throw error;
  }
}
export async function verbEvidence(lemma: string) { return evidence(await requireRelease(), lemma); }
