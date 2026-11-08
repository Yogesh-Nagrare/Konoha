import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SAMPLE_TEXT, planSamples, sampleFileName, manifestKey, wavToM4a } from "../src/pipeline/voiceSamples.js";
import { LANGUAGES } from "../src/providers/languages.js";
import { scriptOk } from "../src/providers/translator/scriptCheck.js";
import { writeWav } from "../src/pipeline/wav.js";
import { runFfmpeg } from "../src/pipeline/ffmpeg.js";
import { rmQuiet } from "./helpers/cleanup.js";

test("every language has a sample sentence written in its own script", () => {
  for (const { code } of LANGUAGES) {
    assert.ok(SAMPLE_TEXT[code], `no sample text for ${code}`);
    assert.ok(scriptOk(SAMPLE_TEXT[code], code), `${code} sample is not in its script`);
  }
});

test("the plan covers every voice a language can use, once per language", () => {
  assert.equal(planSamples({ languages: ["mr-IN"] }).length, 15);
  assert.equal(planSamples({ languages: ["ta-IN"] }).length, 18);
  assert.equal(planSamples({ languages: ["mr-IN", "ta-IN", "mr-IN"] }).length, 33);
});

test("existing samples are skipped, and a v2.5 voice appears only in its own language", () => {
  const have = new Set([manifestKey("timbre-v2.5:Zahira", "mr-IN")]);
  const plan = planSamples({ languages: ["mr-IN"], have });
  assert.equal(plan.length, 14);
  assert.ok(!plan.some((p) => p.name === "Zahira"));
  const all = planSamples({ languages: ["mr-IN", "ta-IN"] });
  assert.ok(!all.some((p) => p.language === "ta-IN" && p.name === "Zahira"));
});

test("file names are safe on Windows and unique", () => {
  const plan = planSamples({ languages: LANGUAGES.map((l) => l.code) });
  const names = plan.map((p) => p.file);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((n) => /^[A-Za-z0-9._-]+$/.test(n)));
  assert.equal(sampleFileName("timbre-v2.5:Zahira", "mr-IN"), "timbre-v2.5_Zahira_mr-IN.m4a");
});

test("an unsupported language is rejected", () => {
  assert.throws(() => planSamples({ languages: ["xx-XX"] }), (e) => e.status === 400);
});

test("a WAV converts to a small AAC .m4a that ffmpeg can read", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-m4a-"));
  try {
    const out = path.join(dir, "s.m4a");
    await wavToM4a(writeWav(new Int16Array(24000 * 2).fill(900), 24000), out);
    assert.ok((await fs.stat(out)).size > 500);
    const { stderr } = await runFfmpeg(["-i", out, "-f", "null", "-"]);
    assert.match(stderr, /Audio: aac/);
    assert.match(stderr, /Duration: 00:00:0[12]/);
  } finally {
    await rmQuiet(dir);
  }
});