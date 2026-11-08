import { parseWav, writeWav, TTS_SAMPLE_RATE } from "./wav.js";

const FADE_SEC = 0.03;
const REPORT_OVER_SEC = 0.02; // cuts shorter than this are inaudible: not reported

// clips: [{ startSec, wav: Buffer }]. A clip never plays past the next clip's start; if it would, its tail is
// cut with a short fade and its index is returned in `trimmed` so the caller can flag it.
export function mixClips({ clips, totalSec, sampleRate = TTS_SAMPLE_RATE }) {
  const order = clips.map((c, i) => ({ ...c, i })).sort((a, b) => a.startSec - b.startSec);
  const total = Math.ceil(totalSec * sampleRate);
  const out = new Int16Array(total);
  const trimmed = [];
  const tol = Math.round(REPORT_OVER_SEC * sampleRate);

  order.forEach((c, k) => {
    const w = parseWav(c.wav);
    if (w.format !== 1 || w.channels !== 1 || w.bits !== 16) throw new Error("The mix needs mono 16-bit PCM clips");
    if (w.sampleRate !== sampleRate) throw new Error(`Clip sample rate ${w.sampleRate} does not match ${sampleRate}`);

    const begin = Math.max(0, Math.round(c.startSec * sampleRate));
    const nextBegin = k + 1 < order.length ? Math.round(order[k + 1].startSec * sampleRate) : total;
    const limit = Math.min(total, nextBegin);
    const n = Math.floor(w.data.length / 2);
    const len = Math.max(0, Math.min(n, limit - begin));

    for (let j = 0; j < len; j++) {
      const v = out[begin + j] + w.data.readInt16LE(j * 2);
      out[begin + j] = Math.max(-32768, Math.min(32767, v));
    }
    if (len < n) {
      const fade = Math.min(Math.round(FADE_SEC * sampleRate), len);
      for (let t = 0; t < fade; t++) {
        const idx = begin + len - fade + t;
        out[idx] = Math.round(out[idx] * (1 - (t + 1) / fade));
      }
      if (n - len > tol) trimmed.push(c.i);
    }
  });

  return { wav: writeWav(out, sampleRate), trimmed };
}