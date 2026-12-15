import { readingLemma } from './reading-lemmas';
import { coverageSpelling, type CoverageCorpus, type CoverageWord } from './coverage';

const words = (text: string) => new Set(text.trim().split(/\s+/u));

const stopWords = {
  en: words(`
    a an the this that these those each every either neither some any no both all another other others such same
    i me my mine myself you your yours yourself yourselves he him his himself she her hers herself it its itself
    we us our ours ourselves they them their theirs themselves who whom whose what which whoever whatever whichever
    someone somebody anyone anybody everyone everybody nobody something anything everything nothing none one ones
    of in at to from by for on as with without about into onto upon within between among across through over under
    above below against around beside behind beyond inside outside beneath towards toward after before during until
    since while when where whether why how and or nor but because if than then so yet though although unless whereas
    here there now thus hence still too very quite rather just even only also already ever never again once almost
    perhaps however therefore furthermore moreover nevertheless otherwise indeed together else anyway
    be am is are was were been being have has had having do does did done doing can could may might must ought
    will would shall should go goes went gone going come comes came coming make makes made making say says said saying
    get gets got gotten getting take takes took taken taking give gives gave given giving let lets letting need needs
    can't cannot couldn't don't doesn't didn't won't wouldn't shouldn't isn't aren't wasn't weren't hasn't haven't hadn't
    i'm you're he's she's it's we're they're i've you've we've they've i'll you'll he'll she'll it'll we'll they'll
    i'd you'd he'd she'd it'd we'd they'd that's what's who's there's here's let's
    zero two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand million
    billion first second third last
    chapter chapters volume volumes page pages edition copyright published print printed contents translator translated
  `),
  fr: words(`
    le la les l un une des du de d au aux ce cet cette ces ci là ça cela ceci celui celle ceux celles
    je j me m moi tu te t toi il ils elle elles on nous vous se s soi lui leur leurs eux en y
    mon ma mes ton ta tes son sa ses notre nos votre vos quel quels quelle quelles chaque quelque quelques
    quelconque quiconque qui que qu quoi dont où lequel laquelle lesquels lesquelles auquel auxquels auxquelles
    duquel desquels desquelles tout tous toute toutes autre autres même mêmes tel tels telle telles aucun aucune rien
    à dans par pour sur sous sans avec contre chez entre vers jusque jusqu'après jusqu'ici après avant depuis pendant
    parmi selon sauf dès près lors hors malgré outre dessus dessous dedans dehors devant derrière auprès autour
    et ou mais donc car ni si comme quand lorsque puisque quoique puis alors ainsi sinon cependant pourtant toutefois
    néanmoins tandis aussi très trop plus moins pas ne n non oui encore déjà toujours jamais assez tant autant
    seulement plutôt enfin certes bien mal presque vraiment ici ailleurs d'abord d'ailleurs aujourd'hui maintenant
    être suis es est sommes êtes sont étais était étions étiez étaient serai seras sera serons serez seront
    serais serait serions seriez seraient sois soit soyons soyez soient fus fut fûmes fûtes furent étant été
    avoir ai as a avons avez ont avais avait avions aviez avaient aurai auras aura aurons aurez auront
    aurais aurait aurions auriez auraient aie aies ait ayons ayez aient eus eut eûmes eûtes eurent ayant eu eue eues
    faire fais fait faisons faites font faisais faisait faisions faisiez faisaient ferai feras fera ferons ferez feront
    ferais ferait ferions feriez feraient fasse fasses fassions fassiez fassent fis fit fîmes fîtes firent faisant faits faite
    aller vais vas va allons allez vont allais allait allions alliez allaient irai iras ira irons irez iront irais irait
    irions iriez iraient aille ailles aillent allai allas alla allâmes allâtes allèrent allé allée allés allées allant
    dire dis dit disons dites disent disais disait disions disiez disaient dirai diras dira dirons direz diront
    dirais dirait dirions diriez diraient dise dises disions disiez disent dîmes dîtes dirent disant dits dite
    pouvoir peux peut pouvons pouvez peuvent pouvais pouvait pouvions pouviez pouvaient pourrai pourras pourra pourrons
    pourrez pourront pourrais pourrait pourrions pourriez pourraient puisse puisses puissions puissiez puissent pu
    pus put pûmes pûtes purent pouvant falloir faut fallait faudra faudrait faille fallut fallu
    zéro deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize vingt trente quarante
    cinquante soixante cent mille million milliard premier première deuxième troisième dernier dernière
    chapitre chapitres tome tomes page pages édition éditions table matières traducteur traduit traduction
  `),
  de: words(`
    der die das den dem des ein eine eines einer einem einen kein keine keines keiner keinem keinen
    ich mich mir du dich dir er ihn ihm sie ihr es wir uns euch ihnen sich man jemand niemand etwas nichts
    mein meine meinem meiner meines meinen dein deine deinem deiner deines deinen sein seine seinem seiner seines
    seinen ihr ihre ihrem ihrer ihres ihren unser unsere unserem unserer unseres unseren euer eure eurem eurer eures euren
    dies dieser diese dieses diesem diesen jener jene jenes jenem jenen jeder jede jedes jedem jeden
    welcher welche welches welchem welchen wer wen wem wessen was solch solche solcher solches solchem solchen
    beide beider beiden beides alle alles aller allem allen manche mancher manches manchem manchen einige einiger einigen
    und oder aber sondern doch denn ob dass daß weil da wenn falls obwohl obgleich solange sobald während damit
    wie wo wohin woher wann warum weshalb wieso daher dann deswegen deshalb darum dennoch jedoch sonst also somit
    an am auf aus bei bis durch für gegen hinter im in ins mit nach neben ohne seit über um unter vom von
    vor zu zum zur zwischen wider außer entlang gegenüber innerhalb außerhalb trotz wegen mittels angesichts
    auch noch schon nun nur jetzt hier dort heute gestern morgen immer nie niemals wieder ganz sehr so zu zwar
    gar bloß eben erst etwa ungefähr kaum fast bereits meist zugleich inzwischen übrigens vielmehr weniger mehr nicht
    ja nein wohl eigentlich mitunter selbst selber einander gerade ebenfalls gleichfalls trotzdem
    sein bin bist ist sind seid war warst waren wart wäre wärest wären wäret sei seist seien gewesen
    haben habe hast hat habt hatte hattest hatten hattet hätte hättest hätten hättet habest gehabt
    werden werde wirst wird werdet wurde wurdest wurden wurdet würde würdest würden würdet geworden worden
    tun tue tust tut tat tatest tatst taten tatet täte tätest täten tätet getan
    machen mache machst macht machte machtest machten machtet gemacht machend
    gehen gehe gehst geht ging gingst gingen gingt gegangen gehend
    kommen komme kommst kommt kam kamst kamen kamt käme kämest kämen kämet gekommen kommend
    sagen sage sagst sagt sagte sagtest sagten sagtet gesagt
    können kann kannst könnt konnte konntest konnten konntet könne könnest könnte könntest könnten könntet gekonnt
    müssen muss mußt musst muß müsst müßt musste mußte musstest mussten mußten musstet müsste müssten müßte
    sollen soll sollst sollt sollte solltest sollten solltet gesollt wollen will willst wollt wollte wollten
    wolltest wolltet gewollt dürfen darf darfst dürft durfte durften dürften dürfte mögen mag magst mögt mochte
    möchten möchte möchtest möchtet null zwei drei vier fünf sechs sieben acht neun zehn elf zwölf hundert tausend
    million milliarde erste erster zweite dritte
    kapitel abschnitt abschnitte band bände seite seiten ausgabe ausgaben inhaltsverzeichnis auflage verlag übersetzt
  `),
};

// Textual content, but usually lower priority than the vocabulary specific to a book.
const commonWords = {
  en: words(`
    right way ways time times day days people person man men woman women thing things year years good better best old new
    great little much many few work works see sees saw seen think thinks thought know knows knew known look looked looks
    put puts putting want wants wanted use used using find finds found tell tells told ask asks asked
  `),
  fr: words(`
    temps année années jour jours monde homme hommes gens femme femmes personne personnes chose choses grand grande grands
    grandes petit petite petits petites nouveau nouvelle nouveaux nouvelles bon bonne bons bonnes mieux idée idées voir vois
    voit voyons voyez voient vu veux veut voulons veulent vouloir voulais voulait voulu dois doit devons doivent devrez
    devait devoir dû mettre met mets mis donne donné donner prendre prend pris savoir sais sait savons savent su sembler
    semble semblent rester reste revenir revient connaître connaît connu
  `),
  de: words(`
    zeit zeiten tag tage jahr jahre mensch menschen mann männer frau frauen leute welt sache sachen ding dinge gut gute
    guter gutes guten neu neue neuer neues neuen groß große großes großer großen klein kleine kleiner kleines kleinen
    finden finde findet fand fanden gefunden sehen sehe sieht sah sahen gesehen geben gebe gibt gab gaben gegeben wissen
    weiß wusste wussten gewusst nehmen nehme nimmt nahm nahmen genommen stehen steht stand standen gestanden bleiben
    bleibt blieb blieben geblieben
  `),
};

const noise = words(`
  isbn issn doi https http www html xhtml epub pdf ocr gutenberg wikisource jstor ibid ibidem opcit
  iii vii viii xii xiii xiv xvi xvii xviii xix xxi xxii xxiii xxiv xxv xxvi xxvii xxviii xxix xxx
`);
const compoundPrefixes = words('self well non anti post pre pré quasi pseudo meta méta ultra socio');

function foldElision(word: string, language: string) {
  if (language === 'fr') return word.replace(/^(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|quoiqu)'/u, '');
  if (language === 'en') return word.replace(/'s$/u, '');
  return word;
}

function plausibleWord(word: string) {
  return word.length >= 3 && word.length <= 48 && /^(?:\p{Script=Latin}\p{M}*)+$/u.test(word)
    && /[aeiouyæœ]/u.test(word.normalize('NFD')) && !/(.)\1{3}/u.test(word);
}

function plausibleSpelling(word: string, attested: ReadonlySet<string>) {
  if (!word.includes('-')) return plausibleWord(word);
  // Keep well-formed compounds supported by the text or a recognizable prefix.
  // An unexplained internal hyphen can be an artifact of PDF extraction.
  const parts = word.split('-');
  return word.length <= 48 && parts.every(plausibleWord)
    && (parts.length === 2 && compoundPrefixes.has(parts[0]) || parts.every(part => attested.has(part)));
}

export interface ReadingPick {
  index: number;
  word: string;
  count: number;
  sections: ReadonlyMap<number, number>;
  forms: string[];
  contexts: CoverageWord['contexts'];
}

export function studyKey(word: string, language: string) {
  return readingLemma(foldElision(coverageSpelling(word), language), language);
}

/** Keep original rows for quotations. Only join an external analysis when it has a single reading. */
export function rankReading(corpus: CoverageCorpus, language: string): ReadingPick[] {
  const code = language.trim().toLowerCase().split(/[-_]/u)[0];
  if (code !== 'en' && code !== 'fr' && code !== 'de') return [];
  const attested = new Set(corpus.words.map(row => row.word));
  const candidates = new Map<string, ReadingPick>();
  const stops = stopWords[code];

  for (const [index, row] of corpus.words.entries()) {
    const form = foldElision(row.word, code);
    if (noise.has(form) || stops.has(row.word) || stops.has(form) || !plausibleSpelling(form, attested)) continue;
    const readings = row.lemmas && new Set(row.lemmas.map(lemma => foldElision(coverageSpelling(lemma),code)));
    const lemma = readings ? (readings.size === 1 ? [...readings][0] : form) : readingLemma(form, code);
    const word = plausibleSpelling(lemma,attested) ? lemma : form;
    if (stops.has(word)) continue;
    const existing = candidates.get(word);
    if (!existing) {
      candidates.set(word, { index, word, count: row.count, sections: row.sections, forms:[form], contexts:row.contexts });
      continue;
    }

    const prior = corpus.words[existing.index];
    if (word === row.word || word !== prior.word && row.count > prior.count) existing.index = index;
    existing.count += row.count;
    if (!existing.forms.includes(form)) existing.forms.push(form);
    const sections = new Map(existing.sections);
    for (const [id, count] of row.sections) sections.set(id,(sections.get(id) ?? 0)+count);
    existing.sections = sections;
    const contexts = [...existing.contexts,...row.contexts];
    // Up to three examples, starting with distinct sections where possible.
    const distinct = new Set<number>();
    const primary = contexts.filter(hit => !distinct.has(hit.section) && distinct.add(hit.section));
    existing.contexts = [...primary,...contexts.filter(hit => !primary.includes(hit))].slice(0,3);
  }

  const common = commonWords[code];
  const ranked = Array.from(candidates.values(), candidate => {
    const { word, count, sections } = candidate;
    const recurrence = 0.7 * Math.log2(Math.min(count, 16)) + Math.log2(Math.min(sections.size, 8));
    const lengthBonus = 0.06 * Math.min(word.length - 3, 5);
    return { ...candidate, score: (1 + recurrence + lengthBonus) * (common.has(word) ? 0.15 : 1) };
  });
  return ranked.sort((a, b) => b.score - a.score || b.count - a.count || (a.word < b.word ? -1 : 1));
}

export function readingPicks(corpus: CoverageCorpus, language: string, known: ReadonlySet<string>, limit = 20): number[] {
  if (!(limit >= 1)) return [];
  const code = language.trim().toLowerCase().split(/[-_]/u)[0];
  const learned = new Set(Array.from(known, word => studyKey(word, code)));
  return rankReading(corpus, code)
    .filter(pick => !learned.has(pick.word) && !pick.forms.some(form => learned.has(form)))
    .slice(0, limit).map(pick => pick.index);
}
