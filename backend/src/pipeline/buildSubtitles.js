export function formatTime(sec) {
  const total = Math.max(0, Math.round(sec * 1000));
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(total / 3600000))}:${p(Math.floor(total / 60000) % 60)}:${p(Math.floor(total / 1000) % 60)},${p(total % 1000, 3)}`;
}

// cues: [{ startSec, endSec, text }]. Empty text is skipped; numbering restarts at 1.
export function buildSrt(cues) {
  return cues
    .filter((c) => c.text?.trim())
    .sort((a, b) => a.startSec - b.startSec)
    .map((c, i) => {
      const text = c.text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n"); // a blank line would end the cue
      return `${i + 1}\n${formatTime(c.startSec)} --> ${formatTime(c.endSec)}\n${text}\n`;
    })
    .join("\n");
}