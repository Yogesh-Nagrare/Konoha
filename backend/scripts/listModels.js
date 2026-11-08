import env from "../src/config/env.js";

const base = env.FALLBACK_LLM_BASE_URL.replace(/\/+$/, "");
if (!base || !env.FALLBACK_LLM_API_KEY) {
  console.error("Set FALLBACK_LLM_BASE_URL and FALLBACK_LLM_API_KEY in .env first.");
  process.exit(1);
}
const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${env.FALLBACK_LLM_API_KEY}` } });
if (!res.ok) {
  console.error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  process.exit(1);
}
const { data = [] } = await res.json();
console.log(`${data.length} models visible to this key:`);
data.map((m) => String(m.id).replace(/^models\//, "")).sort().forEach((id) => console.log("  " + id));
console.log("\nThis list does not say which models are free. Check your key's usage/limits view in AI Studio.");