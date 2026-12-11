const rowA = new Int32Array(80),
  rowB = new Int32Array(80);
/** Расстояние Левенштейна с отсечкой; результат > max значит «слишком далеко». */
export function lev(a: string, b: string, max: number): number {
  const la = a.length,
    lb = b.length;
  if (Math.abs(la - lb) > max || lb > 78) return max + 1;
  let prev = rowA,
    cur = rowB;
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let best = i;
    const ca = a.charCodeAt(i - 1);
    // A path within the edit budget cannot leave this diagonal band.
    const start = Math.max(1, i - max), end = Math.min(lb, i + max);
    if (start > 1) cur[start - 1] = max + 1;
    if (end < lb) cur[end + 1] = max + 1;
    for (let j = start; j <= end; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca === b.charCodeAt(j - 1) ? 0 : 1));
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    const t = prev;
    prev = cur;
    cur = t;
  }
  return prev[lb];
}
