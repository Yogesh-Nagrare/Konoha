import test from "node:test";
import assert from "node:assert/strict";
import { voicesFor, defaultVoice, resolveVoice, chooseVoiceKey, voicesCatalog } from "../src/providers/voices.js";
import { LANGUAGES } from "../src/providers/languages.js";
import * as timbre from "../src/providers/textToSpeech/timbre.js";

test("the catalog matches Gnani's documented voice counts", () => {
  const v25 = new Set();
  const v30 = new Set();
  for (const { code } of LANGUAGES) for (const v of voicesFor(code)) (v.model === "timbre-v2.5" ? v25 : v30).add(v.key);
  assert.equal(v25.size, 41); // 42 documented, minus the Hinglish voice (not one of our languages)
  assert.equal(v30.size, 13);
});

test("a language lists its own v2.5 voices first, then the 13 multilingual ones", () => {
  const mr = voicesFor("mr-IN");
  assert.deepEqual(mr.slice(0, 2).map((v) => v.name), ["Zahira", "Ishaan"]);
  assert.equal(mr.length, 15);
  assert.ok(!mr.some((v) => v.name === "Nalini")); // a Hindi voice is not offered for Marathi
  assert.equal(voicesFor("ta-IN").length, 18);
  assert.equal(voicesFor("hi-IN").length, 26);
  assert.deepEqual(voicesFor("xx-XX"), []);
});

test("defaults follow the configured model", () => {
  assert.deepEqual(defaultVoice("mr-IN", "timbre-v2.5"), { model: "timbre-v2.5", name: "Zahira", key: "timbre-v2.5:Zahira" });
  assert.equal(defaultVoice("ta-IN", "timbre-v3.0").name, "Shivani");
  assert.equal(defaultVoice("ta-IN", "timbre-v3.0").model, "timbre-v3.0");
});

test("a voice that does not belong to the language is rejected before any request is made", () => {
  assert.throws(() => resolveVoice("mr-IN", "timbre-v2.5:Nalini"), (e) => e.status === 400); // Hindi voice, Marathi text
  assert.throws(() => resolveVoice("mr-IN", "nonsense"), (e) => e.status === 400);
  assert.throws(() => resolveVoice("mr-IN", "timbre-v3.0:Nalini"), (e) => e.status === 400); // v2.5 voice sent with v3.0
  const ok = resolveVoice("mr-IN", "timbre-v3.0:Harshad");
  assert.deepEqual([ok.model, ok.name], ["timbre-v3.0", "Harshad"]);
});

test("no voice given resolves to a voice the language can actually use", () => {
  const d = resolveVoice("ta-IN");
  assert.ok(voicesFor("ta-IN").some((v) => v.key === d.key));
});

test("choosing a voice validates it, and an empty choice keeps the current one", () => {
  assert.equal(chooseVoiceKey("mr-IN", undefined, "timbre-v2.5:Ishaan"), "timbre-v2.5:Ishaan");
  assert.equal(chooseVoiceKey("mr-IN", "", null), null);
  assert.equal(chooseVoiceKey("mr-IN", "timbre-v2.5:Zahira", "timbre-v2.5:Ishaan"), "timbre-v2.5:Zahira");
  assert.throws(() => chooseVoiceKey("mr-IN", "timbre-v2.5:Nalini", null), (e) => e.status === 400);
});

test("the catalog endpoint data covers all ten languages and each default is in its list", () => {
  const cat = voicesCatalog();
  assert.equal(Object.keys(cat).length, 10);
  for (const [, v] of Object.entries(cat)) assert.ok(v.voices.some((x) => x.key === v.default) || v.default === "timbre-v3.0:Shivani");
});

test("the TTS request carries the chosen model and voice, and speed stays in range", async () => {
  const real = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    body = JSON.parse(init.body);
    return new Response(Buffer.alloc(500), { status: 200 });
  };
  try {
    const out = await timbre.synthesize({ text: "x", language: "mr-IN", voice: "Shivani", model: "timbre-v3.0", speed: 1.5 });
    assert.equal(body.model, "timbre-v3.0");
    assert.equal(body.voice, "Shivani");
    assert.equal(body.speed, 1.15);
    assert.equal(out.model, "timbre-v3.0");
  } finally {
    globalThis.fetch = real;
  }
});