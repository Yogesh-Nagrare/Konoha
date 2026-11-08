export const MAX_SPEED = 1.15; // Timbre accepts 0.85 to 1.15
const round2 = (n) => Math.round(n * 100) / 100;

// synth(text, speed)    -> { audio, durationSec }
// shorten(text, expectedSec) -> shorter text
// One render per try. Speed is raised first (cheap); the LLM is only asked to shorten when speed alone can't close the gap.
// Speed is assumed to scale duration by 1/speed. That's re-measured every try, so a wrong guess costs a try, not correctness.
export async function fitTiming({ text, slotSec, synth, shorten, maxTries = 3, tolerance = 0.03 }) {
  if (!(slotSec > 0)) throw new Error("fitTiming: the slot must be longer than 0 seconds");
  const limit = slotSec * (1 + tolerance);
  const history = [];
  let best = null;
  let current = text;
  let speed = 1;

  for (let tries = 1; tries <= maxTries; tries++) {
    const { audio, durationSec } = await synth(current, speed);
    history.push({ try: tries, speed, text: current, durationSec });
    if (!best || durationSec < best.durationSec) best = { text: current, speed, durationSec, audio };
    if (durationSec <= limit || tries === maxTries) break;

    const wanted = speed * (durationSec / slotSec) * 1.02;
    const nextSpeed = round2(Math.min(MAX_SPEED, wanted));
    let nextText = current;
    if (wanted > MAX_SPEED + 1e-9) {
      const shorter = await shorten(current, durationSec * (speed / nextSpeed));
      if (typeof shorter === "string" && shorter.trim()) nextText = shorter.trim();
    }
    if (nextText === current && nextSpeed <= speed) break; // nothing left to change: don't waste a TTS call
    current = nextText;
    speed = nextSpeed;
  }

  const overrun = Math.max(0, (best.durationSec / slotSec - 1) * 100);
  return {
    text: best.text,
    speed: best.speed,
    durationSec: best.durationSec,
    audio: best.audio,
    tries: history.length,
    fits: best.durationSec <= limit,
    overrunPct: +overrun.toFixed(1),
    shortened: best.text !== text,
    history,
  };
}