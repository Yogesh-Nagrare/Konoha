// Which recorded sample to play for a voice in a language.
// An exact match wins. Multilingual (v3.0) voices fall back to a sample in another language: the voice's
// character carries over, though its accent in this language may differ.
// v2.5 voices are tied to one language, so they never fall back.
const FALLBACK_ORDER = ["hi-IN", "mr-IN", "en-IN"];

export function pickSample(manifest, voiceKey, language) {
  const exact = manifest?.[`${voiceKey}|${language}`];
  if (exact) return { file: exact, language, exact: true };
  if (!voiceKey.startsWith("timbre-v3.0:")) return null;

  const prefix = `${voiceKey}|`; // includes "|", so "Shivani" can never match "ShivaniX"
  const langs = Object.keys(manifest ?? {})
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length))
    .sort();
  if (!langs.length) return null;
  const lang = FALLBACK_ORDER.find((l) => langs.includes(l)) ?? langs[0];
  return { file: manifest[`${prefix}${lang}`], language: lang, exact: false };
}