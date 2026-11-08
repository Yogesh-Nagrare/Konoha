const R = {
  deva: [[0x0900, 0x097f]], beng: [[0x0980, 0x09ff]], guru: [[0x0a00, 0x0a7f]], gujr: [[0x0a80, 0x0aff]],
  taml: [[0x0b80, 0x0bff]], telu: [[0x0c00, 0x0c7f]], knda: [[0x0c80, 0x0cff]], mlym: [[0x0d00, 0x0d7f]],
  latn: [[0x41, 0x5a], [0x61, 0x7a]],
};
const SCRIPT = {
  "hi-IN": ["Devanagari", R.deva], "mr-IN": ["Devanagari", R.deva], "bn-IN": ["Bengali", R.beng],
  "gu-IN": ["Gujarati", R.gujr], "pa-IN": ["Gurmukhi", R.guru], "ta-IN": ["Tamil", R.taml],
  "te-IN": ["Telugu", R.telu], "kn-IN": ["Kannada", R.knda], "ml-IN": ["Malayalam", R.mlym],
  "en-IN": ["Latin", R.latn],
};

export const scriptName = (lang) => SCRIPT[lang]?.[0] ?? "the correct native";

// Share of letters that are in the expected script. null = no letters at all.
export function scriptRatio(text, lang) {
  const ranges = SCRIPT[lang]?.[1];
  if (!ranges) return null;
  const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
  if (letters.length === 0) return null;
  const hit = letters.filter((ch) => ranges.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b));
  return hit.length / letters.length;
}

// 0.7 leaves room for brand names and loanwords. Tunable. Hindi and Marathi share Devanagari,
// so this check cannot tell those two apart.
export function scriptOk(text, lang, min = 0.7) {
  const r = scriptRatio(text, lang);
  return r !== null && r >= min;
}