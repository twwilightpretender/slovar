/** Skip an equal prefix, using the same UTF-16 units as the index keys. */
function mismatch(a: string, ai: number, b: string, bi: number): number {
  const end = Math.min(a.length, ai + b.length - bi);
  while (ai < end && a.charCodeAt(ai) === b.charCodeAt(bi)) { ai++; bi++; }
  return ai;
}

function withinOneEdit(a: string, ai: number, b: string, bi: number): boolean {
  const delta = (a.length - ai) - (b.length - bi);
  if (Math.abs(delta) > 1) return false;
  const next = mismatch(a, ai, b, bi);
  bi += next - ai;
  return next === a.length || bi === b.length || afterOneEdit(a, next, b, bi, delta);
}

// At a mismatch, the length difference determines which single edit can work.
function afterOneEdit(a: string, ai: number, b: string, bi: number, delta: number): boolean {
  return mismatch(a, ai + Number(delta >= 0), b, bi + Number(delta <= 0)) === a.length;
}

/** Levenshtein distance for the search budgets of one or two edits. */
export function lev(a: string, b: string, max: 1 | 2): number {
  const delta = a.length - b.length;
  if (Math.abs(delta) > max || b.length > 78) return max + 1;
  const i = mismatch(a, 0, b, 0);
  if (i === Math.min(a.length, b.length)) return Math.abs(delta);
  if (Math.abs(delta) <= 1 && afterOneEdit(a, i, b, i, delta)) return 1;
  if (max === 1) return 2;
  if (withinOneEdit(a, i + 1, b, i + 1) ||
      withinOneEdit(a, i + 1, b, i) ||
      withinOneEdit(a, i, b, i + 1)) return 2;
  return 3;
}
