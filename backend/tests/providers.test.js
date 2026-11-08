import test from "node:test";
import assert from "node:assert/strict";
import * as mockTts from "../src/providers/textToSpeech/mock.js";
import * as mockStt from "../src/providers/speechToText/mock.js";
import { clampSpeed } from "../src/providers/textToSpeech/timbre.js";
import { LANGUAGES, isSupported } from "../src/providers/languages.js";

test("mock TTS returns a valid WAV flagged as mock", async () => {
  const out = await mockTts.synthesize({ text: "नमस्ते दुनिया" });
  assert.equal(out.mock, true);
  assert.equal(out.audio.subarray(0, 4).toString(), "RIFF");
  assert.equal(out.audio.subarray(8, 12).toString(), "WAVE");
});

test("mock TTS gets longer for longer text and shorter at higher speed", async () => {
  const short = (await mockTts.synthesize({ text: "hi" })).audio.length;
  const long = (await mockTts.synthesize({ text: "a much longer line of text here" })).audio.length;
  const fast = (await mockTts.synthesize({ text: "a much longer line of text here", speed: 1.15 })).audio.length;
  assert.ok(long > short);
  assert.ok(fast < long);
});

test("mock STT is labelled", async () => {
  const out = await mockStt.transcribe({ filePath: "/x/seg1.wav" });
  assert.equal(out.mock, true);
  assert.match(out.text, /^\[MOCK\]/);
});

test("speed is clamped to Gnani's 0.85-1.15 range", () => {
  assert.equal(clampSpeed(2), 1.15);
  assert.equal(clampSpeed(0.1), 0.85);
  assert.equal(clampSpeed(1), 1);
});

test("all ten Gnani languages are registered", () => {
  assert.equal(LANGUAGES.length, 10);
  assert.ok(isSupported("mr-IN") && isSupported("ta-IN"));
  assert.ok(!isSupported("xx-XX"));
});