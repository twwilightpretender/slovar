import {collectCoverage, coverageSpelling, MAX_COVERAGE_CHARS, MAX_COVERAGE_TYPES, type CoverageSection} from './coverage';

// Running heads may have a changing folio at either end. Ignore ordinary
// punctuated sentences, long lines and paragraphs when looking for repeats.
function heading(line: string) {
  if (line.length > 100) return '';
  const label = line.trim().replace(/^\d+[\s·|–—-]+|[\s·|–—-]+\d+$/gu, '');
  return /^\p{Lu}/u.test(label) && !/[.!?,;:…]$/u.test(label) && label.split(/\s+/u).length <= 9
    ? coverageSpelling(label) : '';
}

export async function collectReadingCorpus(sections: CoverageSection[], check: () => Promise<void> = async () => {}) {
  const repeats = new Map<string, number>();
  let total = 0, pending = 0;
  for (const {text} of sections) {
    total += text.length;
    if (total > MAX_COVERAGE_CHARS) throw Error('Text exceeds 20 million characters');
    for (const [line] of text.matchAll(/[^\r\n]+/gu)) {
      const key = heading(line);
      if (key && (repeats.size < MAX_COVERAGE_TYPES || repeats.has(key))) repeats.set(key, (repeats.get(key) ?? 0) + 1);
    }
    pending += text.length;
    if (pending >= 200_000) { await check(); pending = 0; }
  }

  await check();
  pending = 0;

  // Mask rather than delete. The card must still quote the original UTF-16
  // range, even after a noisy header, replacement character or broken word.
  const blank = (s: string) => ' '.repeat(s.length);
  const cleaned = [];
  for (const {text, title} of sections) {
    const name = coverageSpelling(title);
    const body = text.replace(/[^\r\n]+/gu, line => {
      const key = heading(line);
      return key && (key === name || (repeats.get(key) ?? 0) >= 2 ||
        /^(?:chapter|chapitre|kapitel)\s+(?:[ivxlcdm]+|\d+)(?:\s|$)/u.test(key)) ? blank(line) : line;
    })
    // Don't infer how a line-break hyphen should be joined. Both pieces
    // are unusable as individual flashcards.
    .replace(/(?<![\p{L}\p{M}])[\p{L}\p{M}'’\u00ad]+[-‐\u00ad][ \t]*[\r\n]+[ \t]*[\p{Ll}\p{M}\u00ad]+|(?<![\p{L}\p{M}])[\p{L}\p{M}]*�[\p{L}\p{M}]*/gu, blank);
    cleaned.push({text:body, title});
    pending += text.length;
    if (pending >= 200_000) { await check(); pending = 0; }
  }
  return collectCoverage(cleaned, check);
}
