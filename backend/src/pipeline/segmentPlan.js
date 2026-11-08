// After STT: drop segments with no recognised speech, close the gaps in idx.
// Renumbering runs in ascending order and every new idx <= old idx, so the unique index never collides.
export function planCleanup(segments) {
  const sorted = [...segments].sort((a, b) => a.idx - b.idx);
  const keep = sorted.filter((s) => s.srcText?.trim());
  const removeIds = sorted.filter((s) => !s.srcText?.trim()).map((s) => s._id);
  const renumber = [];
  keep.forEach((s, i) => {
    if (s.idx !== i) renumber.push({ id: s._id, idx: i });
  });
  return { removeIds, renumber, keepCount: keep.length };
}