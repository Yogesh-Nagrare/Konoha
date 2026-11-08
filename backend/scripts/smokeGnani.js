import "dotenv/config";
import fs from "node:fs";

const BASE = process.env.GNANI_BASE_URL || "https://api.vachana.ai";
const KEY = process.env.GNANI_API_KEY;
if (!KEY) { console.error("GNANI_API_KEY missing in .env"); process.exit(1); }

async function tts(text, voice, language, speed = 1.0) {
  const res = await fetch(`${BASE}/api/v1/tts/inference`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key-ID": KEY },
    body: JSON.stringify({
      text, voice, language, speed, model: "timbre-v2.5",
      audio_config: { sample_rate: 24000, num_channels: 1, sample_width: 2, encoding: "linear_pcm", container: "wav" },
    }),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}: ${await res.text()}`);
  return Buffer.from(await res.arrayBuffer());
}

async function stt(wav, language) {
  const form = new FormData();
  form.append("audio_file", new Blob([wav], { type: "audio/wav" }), "clip.wav");
  form.append("language_code", language);
  const res = await fetch(`${BASE}/stt/v3`, { method: "POST", headers: { "X-API-Key-ID": KEY }, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`STT ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

fs.mkdirSync("storage/temp", { recursive: true });

console.log("1) Hindi round trip");
const hi = await tts("नमस्ते, आज हम एक नई वीडियो बनाने जा रहे हैं।", "Nalini", "hi-IN");
fs.writeFileSync("storage/temp/smoke-hi.wav", hi);
console.log("   TTS bytes:", hi.length);
console.log("   STT back:", JSON.stringify(await stt(hi, "hi-IN")));

console.log("2) Marathi + Tamil TTS");
const mr = await tts("नमस्कार, आज आपण एक नवीन व्हिडिओ बनवणार आहोत.", "Zahira", "mr-IN");
const ta = await tts("வணக்கம், இன்று நாம் ஒரு புதிய வீடியோ உருவாக்கப் போகிறோம்.", "Asmita", "ta-IN");
fs.writeFileSync("storage/temp/smoke-mr.wav", mr);
fs.writeFileSync("storage/temp/smoke-ta.wav", ta);
console.log("   mr bytes:", mr.length, " ta bytes:", ta.length);

console.log("3) Two simultaneous TTS calls (rate-limit check)");
const results = await Promise.allSettled([
  tts("पहली पंक्ति।", "Nalini", "hi-IN"),
  tts("दूसरी पंक्ति।", "Nalini", "hi-IN"),
]);
results.forEach((r, i) => console.log(`   call ${i + 1}:`, r.status, r.reason?.message ?? ""));