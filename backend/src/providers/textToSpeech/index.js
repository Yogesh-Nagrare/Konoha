import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import env from "../../config/env.js";
import { dirs } from "../../utils/files.js";
import { defaultVoice } from "../voices.js";
import * as timbre from "./timbre.js";
import * as mock from "./mock.js";

const cacheDir = path.join(dirs.temp, "tts-cache");

// voice + model come from resolveVoice(). With no voice given, the language's default is used.
export async function synthesize({ text, language, voice, model, speed = 1.0 }) {
  const picked = voice ? { name: voice, model: model || env.TTS_MODEL } : defaultVoice(language);
  if (env.MOCK_TTS) return mock.synthesize({ text, voice: picked.name, speed });

  const speedKey = timbre.clampSpeed(speed);
  const key = crypto.createHash("sha1")
    .update(JSON.stringify([picked.model, picked.name, language, speedKey, text]))
    .digest("hex");
  const file = path.join(cacheDir, `${key}.wav`);

  try {
    return { audio: await fs.readFile(file), mimeType: "audio/wav", voice: picked.name, model: picked.model, mock: false, cached: true };
  } catch { /* cache miss */ }

  const out = await timbre.synthesize({ text, language, voice: picked.name, model: picked.model, speed });
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(file, out.audio);
  return out;
}