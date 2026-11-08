import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import env from "../src/config/env.js";
import { languageName } from "../src/providers/languages.js";
import * as timbre from "../src/providers/textToSpeech/timbre.js";
import { planSamples, wavToM4a } from "../src/pipeline/voiceSamples.js";

const USAGE = [
  "Usage: node scripts/generateVoiceSamples.js --languages mr-IN,ta-IN [--own-only] [--limit N] [--yes]",
  "  --own-only  only each language's own Timbre v2.5 voices (multilingual v3.0 voices reuse their existing samples)",
  "  --limit N   stop after N voice calls",
  "  --yes       actually generate. Without it, nothing is spent and the plan is only printed.",
].join("\n");

function fail(message) {
  console.error(message);
  console.error(`\n${USAGE}`);
  process.exit(1);
}

// ---------- arguments ----------
const args = process.argv.slice(2);
const WITH_VALUE = new Set(["--languages", "--limit"]);
const KNOWN = new Set([...WITH_VALUE, "--own-only", "--yes"]);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (!KNOWN.has(a)) fail(`Unknown argument: ${a}`); // a typo must never silently widen what gets generated
  if (WITH_VALUE.has(a)) {
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) fail(`${a} needs a value.`);
    i++;
  }
}
const flag = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const languages = (value("languages") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
if (!languages.length) fail("--languages is required.");

let limit = Infinity;
if (flag("limit")) {
  limit = Number(value("limit"));
  if (!Number.isInteger(limit) || limit < 1) fail("--limit must be a whole number of 1 or more.");
}
const scope = flag("own-only") ? "own" : "all";
const yes = flag("yes");

// ---------- manifest ----------
const dir = fileURLToPath(new URL("../../frontend/public/voice-samples/", import.meta.url));
const manifestPath = path.join(dir, "manifest.json");

async function loadManifest() {
  let raw;
  try {
    raw = await fs.readFile(manifestPath, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return {}; // none yet
    throw err;
  }
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("not an object");
    return data;
  } catch {
    // Never treat a damaged manifest as empty: the next save would overwrite the entries that are in it.
    return fail(`${manifestPath} exists but is not valid JSON. Fix or delete it, then run again. Nothing was changed.`);
  }
}

async function saveManifest() {
  const body = JSON.stringify(manifest, null, 2);
  const tmp = `${manifestPath}.tmp`;
  try {
    await fs.writeFile(tmp, body);
    await fs.rename(tmp, manifestPath);
  } catch {
    await fs.rm(tmp, { force: true }); // e.g. OneDrive briefly locking the file
    await fs.writeFile(manifestPath, body);
  }
}

const manifest = await loadManifest();

// A sample counts as existing only if its file is really there.
const have = new Set();
for (const [key, file] of Object.entries(manifest)) {
  if (await fs.access(path.join(dir, file)).then(() => true, () => false)) have.add(key);
}

// ---------- plan ----------
let plan;
try {
  plan = planSamples({ languages, have, scope });
} catch (err) {
  fail(err.message);
}
if (scope === "own" && plan.some((p) => p.model !== "timbre-v2.5")) {
  fail("--own-only was ignored: src/pipeline/voiceSamples.js is missing the 'scope' change. Nothing was spent.");
}
const missing = plan.length;
plan = plan.slice(0, limit);

const perLanguage = {};
for (const p of plan) perLanguage[p.language] = (perLanguage[p.language] ?? 0) + 1;
const breakdown = Object.entries(perLanguage).map(([l, n]) => `${languageName(l)} ${n}`).join(", ") || "none";

console.log(`${missing} sample(s) missing for ${languages.join(", ")}${scope === "own" ? " (own v2.5 voices only)" : ""}; ${have.size} sample file(s) already exist.`);
console.log(`This run would make ${plan.length} Gnani voice call(s): ${breakdown}.`);
if (scope === "own") console.log("Multilingual v3.0 voices are skipped: they reuse their existing samples from another language.");

if (!yes) {
  console.log("\nDry run only. Add --yes to generate them. This spends Gnani credits even while MOCK_TTS=true.");
  process.exit(0);
}
if (!plan.length) {
  console.log("\nNothing to generate.");
  process.exit(0);
}
if (!env.GNANI_API_KEY) {
  console.error("\nGNANI_API_KEY is empty in .env");
  process.exit(1);
}

console.log("\nStarting in 3 seconds. Press Ctrl+C now to cancel.");
await new Promise((resolve) => setTimeout(resolve, 3000));

// ---------- generate ----------
await fs.mkdir(dir, { recursive: true });
let done = 0;
for (const [i, p] of plan.entries()) {
  try {
    const out = await timbre.synthesize({ text: p.text, language: p.language, voice: p.name, model: p.model, speed: 1.0 });
    await wavToM4a(out.audio, path.join(dir, p.file));
    manifest[p.manifestKey] = p.file;
    await saveManifest(); // after every sample, so stopping loses nothing already made
    done++;
    console.log(`[${i + 1}/${plan.length}] ${languageName(p.language)} · ${p.name} (${p.model}) saved`);
  } catch (err) {
    console.error(`\nStopped after ${done} sample(s): ${err.message}`);
    console.error("The call that failed may still have used one credit. Samples already saved are kept, and running again skips them.");
    process.exit(1);
  }
}
console.log(`\nDone: ${done} new sample(s) in ${dir}`);