import { languageName } from "../languages.js";
import { scriptName } from "./scriptCheck.js";

const systemFor = (target) =>
  `You are a professional dubbing translator. Reply with ONLY the translated line: no quotes, no notes, no explanations. ` +
  `Write in ${languageName(target)} using ${scriptName(target)} script. ` +
  `Write numbers, dates and currency as spoken words, because the line will be read aloud by a speech engine.`;

export function adaptPrompt({ text, sourceLang, targetLang, slotSec }) {
  return [
    { role: "system", content: systemFor(targetLang) },
    {
      role: "user",
      content:
        `Translate this ${languageName(sourceLang)} line into ${languageName(targetLang)} for a video dub. ` +
        `Spoken aloud, it must fit in about ${slotSec.toFixed(1)} seconds, so keep it natural and no longer than the original.\n\nLine: ${text}`,
    },
  ];
}

// How much of the current length to keep: measured from the real audio, minus a 5-point margin.
export const shortenTargetPct = (currentSec, slotSec) =>
  Math.max(30, Math.min(95, Math.floor((slotSec / currentSec) * 100) - 5));

export function shortenPrompt({ text, targetLang, currentSec, slotSec, keepPct }) {
  const name = languageName(targetLang);
  const lead =
    keepPct != null
      ? `Shorten this ${name} line.`
      : `This ${name} line takes ${currentSec.toFixed(1)} seconds to speak but must fit in ${slotSec.toFixed(1)} seconds.`;
  const pct = keepPct ?? shortenTargetPct(currentSec, slotSec);
  return [
    { role: "system", content: systemFor(targetLang) },
    { role: "user", content: `${lead} Rewrite it to about ${pct}% of its current length, keeping the key meaning.\n\nLine: ${text}` },
  ];
}

export function cleanOutput(raw) {
  let t = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  const open = t.indexOf("<think>");
  if (open !== -1) t = t.slice(0, open); // reasoning that never closed
  t = t.replace(/\s+/g, " ").trim();
  return t.replace(/^["“”«'‘]+|["“”»'’]+$/g, "").trim();
}