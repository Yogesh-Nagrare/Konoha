import env from "../../config/env.js";
import { gnaniFetch, GnaniError } from "../gnaniClient.js";

export const clampSpeed = (s) => Math.min(1.15, Math.max(0.85, s)); // Gnani's range, same for both models

export async function synthesize({ text, language, voice, model = env.TTS_MODEL, speed = 1.0 }) {
  if (!text?.trim()) throw new GnaniError("TTS: empty text");
  const res = await gnaniFetch("/api/v1/tts/inference", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      voice,
      model,
      language,
      speed: clampSpeed(speed),
      audio_config: { sample_rate: 24000, num_channels: 1, sample_width: 2, encoding: "linear_pcm", container: "wav" },
    }),
  });
  const audio = Buffer.from(await res.arrayBuffer());
  if (audio.length < 100) throw new GnaniError(`TTS returned ${audio.length} bytes`);
  return { audio, mimeType: "audio/wav", voice, model, mock: false };
}