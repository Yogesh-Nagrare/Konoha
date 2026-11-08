export const AUTO = "auto";

// Default Timbre v2.5 voice per language (from the Gnani voice catalog).
export const LANGUAGES = [
  { code: "hi-IN", name: "Hindi", voice: "Nalini" },
  { code: "mr-IN", name: "Marathi", voice: "Zahira" },
  { code: "ta-IN", name: "Tamil", voice: "Asmita" },
  { code: "te-IN", name: "Telugu", voice: "Suhana" },
  { code: "kn-IN", name: "Kannada", voice: "Saanvi" },
  { code: "ml-IN", name: "Malayalam", voice: "Reshma" },
  { code: "bn-IN", name: "Bengali", voice: "Kirra" },
  { code: "gu-IN", name: "Gujarati", voice: "Falak" },
  { code: "pa-IN", name: "Punjabi", voice: "Mehuli" },
  { code: "en-IN", name: "English", voice: "Kaveri" },
];

export const isSupported = (code) => LANGUAGES.some((l) => l.code === code);
export const getLanguage = (code) => LANGUAGES.find((l) => l.code === code) ?? null;
export const languageName = (code) => getLanguage(code)?.name ?? code;

const bad = (message) => Object.assign(new Error(message), { status: 400 });

export function validateSource(source) {
  if (source !== AUTO && !isSupported(source)) throw bad(`Unsupported source language: ${source}`);
  return source;
}

export function validateTargets(targets, source = AUTO) {
  if (!Array.isArray(targets) || targets.length === 0) throw bad("Choose at least one target language.");
  const unique = [...new Set(targets)];
  const unsupported = unique.filter((t) => !isSupported(t));
  if (unsupported.length) throw bad(`Unsupported target language: ${unsupported.join(", ")}`);
  if (source !== AUTO && unique.includes(source)) {
    throw bad(`Target language cannot be the same as the source (${source}).`);
  }
  return unique;
}

// After auto-detection: which targets run, which are skipped because they equal the source.
export function resolveTargets(sourceLanguage, targets) {
  return {
    run: targets.filter((t) => t !== sourceLanguage),
    skipped: targets.filter((t) => t === sourceLanguage),
  };
}

// Most common supported language in a list of per-segment detections. Ties go to the first seen.
export function majorityLanguage(codes) {
  const counts = new Map();
  for (const c of codes) if (isSupported(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
  let best = null;
  let bestN = 0;
  for (const [code, n] of counts) {
    if (n > bestN) { best = code; bestN = n; }
  }
  return best; // null = nothing usable detected; the caller must ask the user, not guess
}