export const TIMING_FREE_PCT = 3;  // matches the fit tolerance
export const TIMING_ZERO_PCT = 30; // overrun at which the timing score reaches 0
const r3 = (n) => Math.round(n * 1000) / 1000;

export function normalizeForCompare(text) {
  return String(text ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\p{P}\p{S}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a, b) {
  if (a.length < b.length) [a, b] = [b, a];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// 1 = identical after normalisation, 0 = nothing in common, null = both empty.
export function similarity(a, b) {
  const x = Array.from(normalizeForCompare(a));
  const y = Array.from(normalizeForCompare(b));
  if (!x.length && !y.length) return null;
  if (!x.length || !y.length) return 0;
  return 1 - editDistance(x, y) / Math.max(x.length, y.length);
}

export const overrunPct = (durationSec, slotSec) =>
  Math.max(0, +((durationSec / slotSec - 1) * 100).toFixed(1));

export function timingScore(pct) {
  if (pct <= TIMING_FREE_PCT) return 1;
  return Math.max(0, Math.min(1, 1 - (pct - TIMING_FREE_PCT) / (TIMING_ZERO_PCT - TIMING_FREE_PCT)));
}

// Final score is the worse of the two. Without a similarity it is timing only, and says so (partial).
export function combineScores({ overrunPct: over, similarity: sim, threshold }) {
  const timing = timingScore(over);
  const partial = sim == null;
  const finalScore = r3(partial ? timing : Math.min(timing, sim));
  const reasons = [];
  if (timing < threshold) reasons.push(`Dub runs ${over}% longer than the original line`);
  if (!partial && sim < threshold) reasons.push(`Spoken audio matches the text only ${Math.round(sim * 100)}%`);
  return { timingScore: r3(timing), finalScore, partial, flagged: finalScore < threshold, reasons };
}