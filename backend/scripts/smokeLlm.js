import env from "../src/config/env.js";
import { buildFallbackTranslator } from "../src/providers/translator/index.js";
import { scriptRatio } from "../src/providers/translator/scriptCheck.js";

for (const k of ["FALLBACK_LLM_BASE_URL", "FALLBACK_LLM_API_KEY", "FALLBACK_LLM_MODEL"]) {
  if (!env[k]) { console.error(`${k} is empty in .env`); process.exit(1); }
}
const t = buildFallbackTranslator();
const src = "आज हम आपको बताएंगे कि अपने घर पर पौधे कैसे उगाएं।";
const show = (label, text, lang) => console.log(`${label}: ${text}   [script match ${Math.round(scriptRatio(text, lang) * 100)}%]`);

try {
  console.log("Model:", env.FALLBACK_LLM_MODEL, "\nHindi source:", src, "\n");
  const mr = await t.adapt({ text: src, sourceLang: "hi-IN", targetLang: "mr-IN", slotSec: 4 });
  show("Marathi", mr.text, "mr-IN");
  const ta = await t.adapt({ text: src, sourceLang: "hi-IN", targetLang: "ta-IN", slotSec: 4 });
  show("Tamil  ", ta.text, "ta-IN");
  const short = await t.shorten({ text: ta.text, targetLang: "ta-IN", currentSec: 6, slotSec: 3 });
  show("Tamil, shortened to about half", short.text, "ta-IN");
  console.log(`\nLength: ${[...ta.text].length} -> ${[...short.text].length} characters`);
} catch (err) {
  console.error("\nFailed:", err.message);
  process.exit(1);
}