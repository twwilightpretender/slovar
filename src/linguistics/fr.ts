import { constructions, elision, reflexiveUses, type Frame } from './constructions';
import { acceptsParticiple, compoundNames, compoundSlot, person, friant } from './grammar';
import { phrase, acceptsPerson, type VerbPhrase } from './phrase';
import { activeRelease, readPart } from './package';
import type { Mode } from './conjugation';
import { corpusPOS, lefffPOS, type LefffRow } from './valency';
import { spelling } from '../core/normalize';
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
  scenario: string;
}
export interface Analysis {
  entry: Entry; matches: string[][]; approximate: boolean; prefix: string;
  reflexive?: boolean; tail?: string; compound?: CompoundMatch[]; mode?: Mode; subject?: string;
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

export async function readerLemmas(word: string) {
  const release = await activeRelease();
  if (!release) return undefined;
  const lemmas = new Map<string, Set<string>>();
  const normalized = spelling(word);
  for (const {entry: [[lemma, , pos]], approximate} of await analyseWord(release, normalized)) {
    if (approximate || spelling(lemma) === normalized) continue;
    const categories = lemmas.get(lemma) ?? new Set<string>();
    categories.add(pos);
    lemmas.set(lemma, categories);
  }
  return [...lemmas].map(([lemma, categories]) => ({lemma, categories: [...categories]}));
}

function validElisions(group: VerbPhrase, lemma: string, initialH?:boolean) {
  const short = ["j'", "qu'", "m'", "t'", "s'", "l'", "n'"];
  const full = ['je','que','me','te','se','le','la','ne'];
  return group.elisions.every(([prefix,follower]) => {
    if (prefix.endsWith("'")) return short.includes(prefix) && elision(follower,lemma,initialH) === true;
    if (full.includes(prefix)) return elision(follower,lemma,initialH) === false;
    return true;
  });
}

export async function analyse(text: string): Promise<Analysis[]> {
  return analyseWord(await requireRelease(), text.trim());
}

async function analyseWord(release: Release, word: string): Promise<Analysis[]> {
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
      const data = await evidence(release, lemma);
      const reflexive = !!group.reflexive;
      if (!validElisions(group,lemma,data.initialH)) continue;
      if (group.postObject && !(lemma === 'laver' && reflexive) || group.tail && !(lemma === 'rendre' && reflexive)) continue;
      const uses = reflexiveUses(lemma,data);
      if (group.directObject && !constructions(result.entry, data, reflexive, group.tail).some(frame => frame.directObject)) continue;
      if (reflexive && !uses.available || !reflexive && uses.default) continue;
      const matches = result.matches.filter(f => {
        const index = person(f);
        if (reflexive && (uses.pluralOnly && index>=0 && index<3 ||
            uses.impersonal && (index>=0 && (index!==2 || group.subject && group.subject!=='il') || f[3]==='imperative' || group.gerund))) return false;
        if (group.subject && (result.entry[0][3]==='impersonnel' || lemma==='falloir') &&
            index===2 && group.subject!=='il') return false;
        return acceptsPerson(group, index, f[3], f[5]);
      });
      if (matches.length) output.push({...result, matches, reflexive, tail:group.postObject ? 'les mains' : group.tail,
        mode:group.mode, subject:group.subject});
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
    if (group.postObject && group.directObject) continue;
    const tail = group.postObject ? 'les mains' : group.tail;
    const frames = constructions(result.entry, data, reflexive, tail);
    const compound = new Map<string, CompoundMatch>();
    for (const aux of auxiliaryResults) {
      for (const form of aux.matches) {
        const label = compoundNames[form[3]+':'+form[5]];
        if (!label || !acceptsPerson(group,person(form),form[3],form[5])) continue;
        if (group.directObject && form[3]==='imperative' && group.mode!=='negative') continue;
        if (!validElisions(group,aux.entry[0][0])) continue;
        for (const frame of frames.filter(frame => frame.auxiliary === aux.entry[0][0])) {
          if (!compoundSlot(result.entry,form,frame)) continue;
          if ((frame.impersonal || result.entry[0][3]==='impersonnel' || lemma==='falloir') &&
              group.subject && group.subject!=='il') continue;
          for (const part of result.matches) {
            if (part[3] !== 'participle' || part[5] !== 'past') continue;
            const subjectGender = /^(elle|elles)$/.test(group.subject || '') ? 'feminine'
              : /^(il|ils)$/.test(group.subject || '') ? 'masculine' : undefined;
            if (frame.agreement !== 'none' && subjectGender &&
                ![subjectGender, 'invariable'].includes(part[4])) continue;
            if (group.directObject && !frame.directObject) continue;
            if (frame.tail === 'les mains' && !group.postObject && !group.directObject) continue;
            const object = group.directObject;
            let agreement: Frame['object'];
            if (object) {
              const number = object === 'les' ? 'plural' : 'singular';
              const gender = object === 'le' ? 'masculine' : object === 'la' ? 'feminine' : part[4];
              agreement = [gender,number];
              if (!acceptsParticiple({...frame,object:agreement},part,form[2])) continue;
            } else if (!acceptsParticiple(frame,part,form[2])) continue;
            const title = group.gerund ? 'Gérondif passé' : label;
            const match = {auxiliary:frame.auxiliary, form, participle:part[0], reflexive, object:agreement, label:title, scenario:frame.title};
            const key=[title,form[0],form[6],form[2],part[0],frame.title].join('|');
            compound.set(key,match);
            if(form[3]==='subjunctive' && form[5]==='imperfect' && !normalized.startsWith('que ') && !normalized.startsWith("qu'")){
              compound.set(key+'|literary',{...match,label:'Conditionnel · passé deuxième forme (littéraire)'});
            }
          }
        }
      }
    }
    if (compound.size) output.push({...result, matches:[], compound:[...compound.values()], reflexive, tail, mode:group.mode,
      subject:group.subject,
      approximate:result.approximate || auxiliaryResults.every(a => a.approximate)});
  }
  return output.length ? output : whole;
}
export type Evidence = [id: string, paradigm: string, auxiliary: 'avoir' | 'être', directObject: boolean, arguments: string];
export interface LexicalEvidence { tags: string[]; lefff: Evidence[]; rows?: LefffRow[]; initialH?: boolean; wiktionary?: number; corpusAvoir?: number; wikiConjugation?: {pageid:number;revid:number} }
interface LexicalRelease {
  frames: Record<string,string[]>;
  lefff?: {records: Record<string,Evidence[]>};
  valency?: {records: Record<string,LefffRow[]>};
  elision?: Record<string,'hm'|'pel'>;
  wiktionary?: {records: Record<string,number>};
  corpusAvoir?: {records: Record<string,number>};
  wikiConjugation?: {records: Record<string,{pageid:number;revid:number}>};
}
let data: {version:string; value:Promise<LexicalRelease>} | undefined;
async function optionalShard<T>(release: Release, name: string) {
  if (Object.hasOwn(release.files,name+'.gz')) return shard<T>(release,name);
}
async function packageJson<T>(release: Release, name: string): Promise<T | undefined> {
  return (await readPart(release,name))?.json();
}
function lexicalRelease(release: Release) {
  const version = ['frames.json','lefff.json','lefff-frames.gz','elision.json','wiktionary-aux.json','corpus-aux.json','wiki-conjugation-aux.json'].map(name=>release.files[name]).join(':');
  if (data?.version !== version) {
    const value = Promise.all([
      packageJson<LexicalRelease['frames']>(release,'frames.json'),
      packageJson<LexicalRelease['lefff']>(release,'lefff.json'),
      optionalShard<LexicalRelease['valency']>(release,'lefff-frames'),
      packageJson<LexicalRelease['elision']>(release,'elision.json'),
      packageJson<LexicalRelease['wiktionary']>(release,'wiktionary-aux.json'),
      packageJson<LexicalRelease['corpusAvoir']>(release,'corpus-aux.json'),
      packageJson<LexicalRelease['wikiConjugation']>(release,'wiki-conjugation-aux.json'),
    ]).then(([frames,lefff,valency,elision,wiktionary,corpusAvoir,wikiConjugation])=>({frames:frames || {},lefff,valency,elision,wiktionary,corpusAvoir,wikiConjugation})).catch(error=>{
      if (data?.version === version) data = undefined;
      throw error;
    });
    data = {version,value};
  }
  return data.value;
}
async function evidence(release: Release, lemma: string): Promise<LexicalEvidence> {
  const {frames,lefff,valency,elision,wiktionary,corpusAvoir,wikiConjugation} = await lexicalRelease(release);
  const h = elision?.[lemma];
  return {
    tags:Object.hasOwn(frames,lemma) ? frames[lemma] : [],
    lefff:lefff && Object.hasOwn(lefff.records,lemma) ? lefff.records[lemma] : [],
    rows:valency?.records['v:'+lemma],
    initialH:h && h==='hm',
    wiktionary:wiktionary && Object.hasOwn(wiktionary.records,lemma) ? wiktionary.records[lemma] : undefined,
    corpusAvoir:corpusAvoir && Object.hasOwn(corpusAvoir.records,lemma) ? corpusAvoir.records[lemma] : undefined,
    wikiConjugation:wikiConjugation && Object.hasOwn(wikiConjugation.records,lemma) ? wikiConjugation.records[lemma] : undefined,
  };
}
export async function verbEvidence(lemma: string) { return evidence(await requireRelease(), lemma); }

export async function government(lemma:string, pos:string) {
  const {valency} = await lexicalRelease(await requireRelease());
  return valency ? valency.records[lefffPOS[pos]+':'+lemma] || [] : undefined;
}

export type CorpusExample = [split: string, id: string, text: string];
type Pair = [kind:string, head:string, dependent:string, prep:string, count:number, example:number];
export interface Association {
  kind:string; head:string; dependent:string; prep:string; count:number; example:CorpusExample;
}
interface Corpus {
  index:Record<string,number[]>; pairs:Pair[]; splits:string[]; examples:[number,string,string][];
}
let corpusData: {hash:string; value:Promise<Corpus|undefined>} | undefined;
export async function associations(lemma:string, pos:string): Promise<Association[] | undefined> {
  const release = await requireRelease();
  const hash = release.files['collocations.gz'];
  if (!hash) return undefined;
  if (corpusData?.hash !== hash) {
    const value = shard<Corpus>(release,'collocations').catch(error=>{
      if (corpusData?.hash===hash) corpusData=undefined;
      throw error;
    });
    corpusData={hash,value};
  }
  const corpus = await corpusData.value;
  if (!corpus) return undefined;
  return (corpus.index[corpusPOS[pos]+':'+exact(lemma)] || []).map(index=>{
    const [kind,head,dependent,prep,count,example] = corpus.pairs[index];
    const [split,id,text] = corpus.examples[example];
    return {kind,head,dependent,prep,count,example:[corpus.splits[split],id,text]};
  });
}

export type SynonymGroup = [label: string, words: string[]];
export type SynonymEntry = [headword: string, groups: SynonymGroup[]];
export const synonymKey = (word: string) => exact(word.trim());
interface Thesaurus { entries: Record<string, SynonymEntry[]> }
let thesaurusData: {hash: string; value: Promise<Thesaurus>} | undefined;
export async function synonyms(word: string): Promise<SynonymEntry[] | undefined> {
  const release = await requireRelease();
  const hash = release.files['synonyms.gz'];
  if (!hash) return undefined;
  if (thesaurusData?.hash !== hash) {
    const value = shard<Thesaurus>(release, 'synonyms').catch(error => {
      if (thesaurusData?.hash === hash) thesaurusData = undefined;
      throw error;
    });
    thesaurusData = {hash, value};
  }
  const {entries} = await thesaurusData.value;
  const key = synonymKey(word);
  return key && Object.hasOwn(entries, key) ? entries[key] : [];
}
