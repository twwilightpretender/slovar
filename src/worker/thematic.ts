import type { ThematicHit } from '../core/protocol';
import type { Reader } from '../readers/types';
import { plainFast } from '../core/fold';

const ENTRY_LIMIT = 1500;
const HIT_LIMIT = 8;
const TEXT_LIMIT = 4_000_000;
const tokenPart = "(?:(?!ʼ)[\\p{L}\\p{N}])(?:(?!ʼ)[\\p{L}\\p{M}\\p{N}])*";
const tokenPattern = new RegExp(tokenPart + "(?:['’‘ʼ\\-‐‑]" + tokenPart + ")*", 'gu');
const tokenKey = (word: string) => word.toLowerCase().normalize('NFC').replace(/[’‘ʼ]/g, "'");
const space = (s: string) => s.replace(/\s+/g, ' ');

type Article = { entry: number; heading: string; text: string };
type Posting = { article: Article; start: number; end: number };

export async function buildThematicIndex(reader: Reader, current: () => boolean) {
  const postings = new Map<string, Posting[]>();
  const articles = new Map<number, Article>();
  const bodies = new Set<number>();
  let totalLength = 0;
  for (let entry = 0; entry < Math.min(reader.headwords.length, ENTRY_LIMIT); entry++) {
    if (entry % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    if (!current()) return;
    const body = reader.bodyId?.(entry) ?? entry;
    if (bodies.has(body)) continue;
    bodies.add(body);
    let text: string;
    try { text = reader.text ? await reader.text(entry) : plainFast(await reader.read(entry)); } catch { continue; }
    if(text.startsWith('@@@LINK='))continue;
    if (!current()) return;
    totalLength += text.length;
    if (totalLength > TEXT_LIMIT) break;
    const article = { entry, heading: reader.headwords[entry], text };
    articles.set(entry, article);
    for (const token of text.matchAll(tokenPattern)) {
      const key = tokenKey(token[0]), start = token.index, end = start + token[0].length;
      const list = postings.get(key);
      const posting = { article, start, end };
      if (list) list.push(posting);
      else postings.set(key, [posting]);
    }
  }
  return { postings, articles };
}

export type ThematicIndex = NonNullable<Awaited<ReturnType<typeof buildThematicIndex>>>;

export function findThematicMentions(index: ThematicIndex, q: string, generation: number, sourceId: string): ThematicHit[] {
  const query = q.trim();
  if (!query || query.length > 200) return [];
  const words = [...query.matchAll(tokenPattern)].map(token => tokenKey(token[0]));
  if (!words.length || words.join(' ') !== tokenKey(space(query))) return [];
  const phraseTail = words.slice(1);
  const following = new RegExp('\\s+(' + tokenPattern.source + ')', 'uy');
  const hits: ThematicHit[] = [];
  const seen = new Set<number>();
  for (const { article, start, end } of index.postings.get(words[0]) ?? []) {
    const { entry, heading, text } = article;
    if (seen.has(entry)) continue;
    // Phrase tokens must be adjacent with whitespace between them in the source.
    following.lastIndex = end;
    if (!phraseTail.every(word => {
      const next = following.exec(text);
      return next && tokenKey(next[1]) === word;
    })) continue;
    const matchEnd = following.lastIndex;
    seen.add(entry);
    const left = Math.max(0, start - 65), right = Math.min(text.length, matchEnd + 85);
    hits.push({ generation, sourceId, entry, heading, snippet: {
      before: (left ? '…' : '') + space(text.slice(left, start)),
      match: text.slice(start, matchEnd),
      after: space(text.slice(matchEnd, right)) + (right < text.length ? '…' : ''),
    } });
    if (hits.length === HIT_LIMIT) break;
  }
  return hits;
}
