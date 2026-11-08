import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runFfmpeg } from "./ffmpeg.js";
import { isSupported } from "../providers/languages.js";
import { voicesFor } from "../providers/voices.js";
import { httpError } from "../utils/httpError.js";

// One short line per language: "Hello, this is a sample of my voice for your video."
// I wrote these myself and can't verify the wording. Edit any of them here before generating.
export const SAMPLE_TEXT = {
  "hi-IN": "नमस्ते, यह आपके वीडियो के लिए मेरी आवाज़ का एक नमूना है।",
  "mr-IN": "नमस्कार, हा तुमच्या व्हिडिओसाठी माझ्या आवाजाचा नमुना आहे.",
  "ta-IN": "வணக்கம், இது உங்கள் வீடியோவிற்கான என் குரலின் மாதிரி.",
  "te-IN": "నమస్కారం, ఇది మీ వీడియో కోసం నా స్వరం యొక్క నమూనా.",
  "kn-IN": "ನಮಸ್ಕಾರ, ಇದು ನಿಮ್ಮ ವೀಡಿಯೊಗಾಗಿ ನನ್ನ ಧ್ವನಿಯ ಮಾದರಿ.",
  "ml-IN": "നമസ്കാരം, ഇത് നിങ്ങളുടെ വീഡിയോയ്ക്കുള്ള എന്റെ ശബ്ദത്തിന്റെ ഒരു മാതൃകയാണ്.",
  "bn-IN": "নমস্কার, এটি আপনার ভিডিওর জন্য আমার কণ্ঠস্বরের একটি নমুনা।",
  "gu-IN": "નમસ્તે, આ તમારા વિડિયો માટે મારા અવાજનો એક નમૂનો છે.",
  "pa-IN": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਇਹ ਤੁਹਾਡੇ ਵੀਡੀਓ ਲਈ ਮੇਰੀ ਆਵਾਜ਼ ਦਾ ਇੱਕ ਨਮੂਨਾ ਹੈ।",
  "en-IN": "Hello, this is a sample of my voice for your video.",
};

export const manifestKey = (voiceKey, language) => `${voiceKey}|${language}`;
// Windows doesn't allow ":" in file names.
export const sampleFileName = (voiceKey, language) => `${voiceKey.replace(":", "_")}_${language}.m4a`;

// Every voice a language can use, in that language. `have` = manifest keys that already exist (skipped).
export function planSamples({ languages, have = new Set() }) {
  const out = [];
  for (const language of [...new Set(languages)]) {
    if (!isSupported(language)) throw httpError(400, `Unsupported language: ${language}`);
    for (const v of voicesFor(language)) {
      const mk = manifestKey(v.key, language);
      if (have.has(mk)) continue;
      out.push({ language, voiceKey: v.key, name: v.name, model: v.model, text: SAMPLE_TEXT[language], file: sampleFileName(v.key, language), manifestKey: mk });
    }
  }
  return out;
}

// WAV in, small AAC .m4a out (about 48 kbps), which every current browser can play.
export async function wavToM4a(wavBuffer, outPath) {
  const tmp = path.join(os.tmpdir(), `reach-sample-${process.pid}-${Date.now()}.wav`);
  await fs.writeFile(tmp, wavBuffer);
  try {
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await runFfmpeg(["-i", tmp, "-ac", "1", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", outPath]);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}