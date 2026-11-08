import env from "../config/env.js";
import { getLanguage, languageName, LANGUAGES } from "./languages.js";
import { httpError } from "../utils/httpError.js";

export const V25 = "timbre-v2.5";
export const V30 = "timbre-v3.0";
const LABEL = { [V25]: "Timbre v2.5", [V30]: "Timbre v3.0" };

// From Gnani's voice catalog. A v2.5 voice has one preferred language, so it is listed under it.
// (Poorvi, the Hinglish voice, is left out: Hinglish is not one of our target languages.)
const V25_BY_LANGUAGE = {
  "hi-IN": [["Nalini", "F"], ["Bhavna", "F"], ["Yashvi", "F"], ["Urmila", "F"], ["Jwala", "F"], ["Chitra", "F"], ["Ambuja", "F"],
            ["Deepak", "M"], ["Roopesh", "M"], ["Vikrant", "M"], ["Hemraj", "M"], ["Jalaj", "M"], ["Omkar", "M"]],
  "en-IN": [["Kaveri", "F"], ["Trupti", "F"], ["Devika", "F"], ["Pranav", "M"], ["Shlok", "M"], ["Girish", "M"]],
  "ta-IN": [["Asmita", "F"], ["Trisha", "F"], ["Brinda", "F"], ["Vedika", "F"], ["Noopur", "F"]],
  "te-IN": [["Suhana", "F"], ["Lehara", "F"], ["Lavanya", "F"], ["Yukti", "F"], ["Varuni", "F"]],
  "kn-IN": [["Saanvi", "F"], ["Kavin", "M"]],
  "ml-IN": [["Reshma", "F"], ["Riyaan", "M"]],
  "mr-IN": [["Zahira", "F"], ["Ishaan", "M"]],
  "bn-IN": [["Kirra", "F"], ["Dhruva", "M"]],
  "gu-IN": [["Falak", "F"], ["Veera", "M"]],
  "pa-IN": [["Mehuli", "F"], ["Zayan", "M"]],
};
// v3.0 voices speak every supported language.
const V30_VOICES = [["Shivani", "F"], ["Lakshmi", "F"], ["Kalpana", "F"], ["Chetana", "F"], ["Vasudha", "F"], ["Riyaa", "F"], ["Tarika", "F"],
                    ["Avinash", "M"], ["Shubham", "M"], ["Prakash", "M"], ["Devansh", "M"], ["Yashraj", "M"], ["Harshad", "M"]];

const entry = (model, [name, g]) => ({
  key: `${model}:${name}`, name, gender: g === "F" ? "Female" : "Male", model, modelLabel: LABEL[model],
});

// The voices a language can use: its own v2.5 voices first, then the multilingual v3.0 ones.
export function voicesFor(language) {
  const own = (V25_BY_LANGUAGE[language] ?? []).map((v) => entry(V25, v));
  if (!own.length) return [];
  return [...own, ...V30_VOICES.map((v) => entry(V30, v))];
}

export function defaultVoice(language, ttsModel = env.TTS_MODEL) {
  if (ttsModel === V30) return { model: V30, name: "Shivani", key: `${V30}:Shivani` };
  const lang = getLanguage(language);
  if (!lang) throw httpError(400, `Unsupported language: ${language}`);
  return { model: V25, name: lang.voice, key: `${V25}:${lang.voice}` };
}

// A voice key is "<model>:<name>". No key means the default. A voice that doesn't fit the language is a 400.
export function resolveVoice(language, key) {
  if (!key) return defaultVoice(language);
  const hit = voicesFor(language).find((v) => v.key === key);
  if (!hit) throw httpError(400, `That voice is not available for ${languageName(language)}.`);
  return { model: hit.model, name: hit.name, key: hit.key };
}

// Used when starting a dub: validate a requested voice, or keep the one already chosen.
export function chooseVoiceKey(language, requested, current = null) {
  if (requested == null || requested === "") return current ?? null;
  return resolveVoice(language, requested).key;
}

export const voicesCatalog = () =>
  Object.fromEntries(LANGUAGES.map((l) => [l.code, { default: defaultVoice(l.code).key, voices: voicesFor(l.code) }]));