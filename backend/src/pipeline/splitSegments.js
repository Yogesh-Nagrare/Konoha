import fs from "node:fs/promises";
import path from "node:path";
import { runFfmpeg, probeDuration } from "./ffmpeg.js";

const r3 = (n) => Math.round(n * 1000) / 1000;

// Reads ffmpeg's silencedetect log into [{start, end}] silence intervals.
export function parseSilences(stderr, duration) {
  const silences = [];
  let open = null;
  for (const line of stderr.split(/\r?\n/)) {
    let m = line.match(/silence_start:\s*(-?\d+(?:\.\d+)?)/);
    if (m) { open = Math.max(0, parseFloat(m[1])); continue; }
    m = line.match(/silence_end:\s*(-?\d+(?:\.\d+)?)/);
    if (m && open !== null) {
      silences.push({ start: open, end: Math.min(duration, parseFloat(m[1])) });
      open = null;
    }
  }
  if (open !== null) silences.push({ start: open, end: duration }); // file ends in silence
  return silences;
}

// Silences -> speech segments: [{start, end}] in seconds.
export function buildSegments({
  silences,
  duration,
  minSpeech = 0.3, // drop blips shorter than this
  mergeGap = 0.25, // join speech separated by less than this
  minLen = 1.0,    // segments shorter than this get merged into a neighbour...
  shortGap = 1.0,  // ...if the gap to it is at most this
  maxLen = 25,     // Gnani STT REST accepts 30 s, keep a safety margin
}) {
  // 1. speech = the gaps between silences
  let speech = [];
  let cursor = 0;
  for (const s of [...silences].sort((a, b) => a.start - b.start)) {
    if (s.start > cursor) speech.push({ start: cursor, end: Math.min(s.start, duration) });
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < duration) speech.push({ start: cursor, end: duration });

  // 2. join near-touching speech
  const joined = [];
  for (const sp of speech) {
    const prev = joined[joined.length - 1];
    if (prev && sp.start - prev.end <= mergeGap) prev.end = sp.end;
    else joined.push({ ...sp });
  }

  // 3. drop blips
  const segs = joined.filter((s) => s.end - s.start >= minSpeech);

  // 4. fold very short segments into a neighbour
  const folded = [];
  for (let i = 0; i < segs.length; i++) {
    const s = { ...segs[i] };
    const short = s.end - s.start < minLen;
    const prev = folded[folded.length - 1];
    if (short && prev && s.start - prev.end <= shortGap) { prev.end = s.end; continue; }
    if (short && segs[i + 1] && segs[i + 1].start - s.end <= shortGap) {
      segs[i + 1] = { start: s.start, end: segs[i + 1].end };
      continue;
    }
    folded.push(s);
  }

  // 5. split anything longer than maxLen into equal parts
  const out = [];
  for (const s of folded) {
    const len = s.end - s.start;
    const parts = Math.ceil(len / maxLen);
    const step = len / parts;
    for (let p = 0; p < parts; p++) {
      out.push({ start: r3(s.start + p * step), end: r3(p === parts - 1 ? s.end : s.start + (p + 1) * step) });
    }
  }
  return out;
}

export async function splitAudio({ wavPath, outDir, noiseDb = -35, minSilenceSec = 0.35, pad = 0.1, ...opts }) {
  const duration = await probeDuration(wavPath);
  const { stderr } = await runFfmpeg([
    "-nostats", "-i", wavPath,
    "-af", `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
    "-f", "null", "-",
  ]);
  const segs = buildSegments({ silences: parseSilences(stderr, duration), duration, ...opts });

  await fs.mkdir(outDir, { recursive: true });
  const result = [];
  for (let i = 0; i < segs.length; i++) {
    const { start, end } = segs[i];
    const clipStart = Math.max(0, start - pad);
    const clipEnd = Math.min(duration, end + pad);
    const clipPath = path.join(outDir, `seg_${String(i + 1).padStart(4, "0")}.wav`);
    await runFfmpeg([
      "-i", wavPath, "-ss", String(clipStart), "-t", String(clipEnd - clipStart),
      "-c:a", "pcm_s16le", clipPath,
    ]);
    result.push({ idx: i, startSec: start, endSec: end, clipPath });
  }
  return result; // empty array = no speech found; the caller must report that, not invent segments
}