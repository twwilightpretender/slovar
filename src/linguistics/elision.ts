// Shared by conjugation and valency. An unknown h needs dictionary
// evidence: guessing would conflate h muet with h aspiré.
export function elision(word: string, lemma: string, initialH?: boolean): boolean | undefined {
  if (/^y(?:$|['’])/i.test(word)) return true;
  if (/^[aeiouœæ]/i.test(word.normalize('NFD'))) return true;
  if (!/^h/i.test(word)) return false;
  const h: Record<string, boolean> = { habiller: true, habituer: true, honorer: true, haïr: false };
  return initialH ?? h[lemma];
}
