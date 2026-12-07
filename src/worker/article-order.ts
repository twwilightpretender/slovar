/** One representative per body, ordered by offset. Preserve the first
 * original entry for duplicate offsets; no per-entry JS Map or tuple arrays. */
export function orderedArticles(n: number, bodyId?: (i: number) => number): Uint32Array {
  const ids = new Uint32Array(n);
  if (!bodyId) { for (let i = 0; i < n; i++) ids[i] = i; return ids; }
  let previous = -Infinity, used = 0, sorted = true;
  for (let i = 0; i < n; i++) {
    const b = bodyId(i);
    if (b < previous) { sorted = false; break; }
    if (b !== previous) ids[used++] = i;
    previous = b;
  }
  if (sorted) return ids.subarray(0, used);
  const offsets = new Float64Array(n);
  for (let i = 0; i < n; i++) { ids[i] = i; offsets[i] = bodyId(i); }
  ids.sort((a,b) => offsets[a] - offsets[b] || a - b);
  used = 0; previous = -Infinity;
  for (const i of ids) {
    const b = offsets[i];
    if (b !== previous) ids[used++] = i;
    previous = b;
  }
  return ids.subarray(0, used);
}
