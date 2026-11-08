import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import env from "../src/config/env.js";
import Project from "../src/models/Project.js";
import Segment from "../src/models/Segment.js";
import Version from "../src/models/Version.js";
import { dubHandler, projectStatusFromDubs, isReusableDub } from "../src/jobs/dub.job.js";
import { parseWav, writeWav, wavDuration } from "../src/pipeline/wav.js";
import { fitTiming } from "../src/pipeline/fitTiming.js";
import { mixClips } from "../src/pipeline/mixAudio.js";
import { buildSrt, formatTime } from "../src/pipeline/buildSubtitles.js";
import { translationSet } from "../src/utils/segmentStore.js";
import { projectPaths } from "../src/utils/files.js";
import * as mockTts from "../src/providers/textToSpeech/mock.js";
import { connectTestDb, disconnectTestDb } from "./helpers/testDb.js";
import { pickDubsToStart } from "../src/utils/projectStore.js";
import { rmQuiet } from "./helpers/cleanup.js";
import { resolveVoice } from "../src/providers/voices.js";

const enabled = Boolean(process.env.TEST_MONGODB_URI && env.MOCK_TTS && env.LLM_PROVIDER === "mock");
const dbOpts = { skip: !enabled && "needs TEST_MONGODB_URI, MOCK_TTS=true and LLM_PROVIDER=mock (never spends API calls)" };
after(disconnectTestDb);

const RATE = 24000;
const tone = (sec, amp = 1000, rate = RATE) => writeWav(new Int16Array(Math.round(sec * rate)).fill(amp), rate);
const at = (wav, sec) => parseWav(wav).data.readInt16LE(Math.round(sec * RATE) * 2);

// ---------- wav + mix ----------
test("wavDuration reads the length of the mock TTS audio", async () => {
  const { audio } = await mockTts.synthesize({ text: "x".repeat(100) });
  assert.ok(Math.abs(wavDuration(audio) - 7) < 0.01);
});

test("mix places each clip at its start time and leaves gaps silent", () => {
  const { wav, trimmed } = mixClips({ clips: [{ startSec: 0, wav: tone(1) }, { startSec: 2, wav: tone(1) }], totalSec: 4 });
  assert.equal(at(wav, 0.5), 1000);
  assert.equal(at(wav, 1.5), 0);
  assert.equal(at(wav, 2.5), 1000);
  assert.equal(at(wav, 3.5), 0);
  assert.deepEqual(trimmed, []);
  assert.ok(Math.abs(wavDuration(wav) - 4) < 0.001);
});

test("a clip that runs into the next one is cut with a fade and reported", () => {
  const { wav, trimmed } = mixClips({ clips: [{ startSec: 0, wav: tone(3) }, { startSec: 2, wav: tone(1) }], totalSec: 4 });
  assert.deepEqual(trimmed, [0]);
  assert.equal(at(wav, 1), 1000);
  assert.ok(Math.abs(parseWav(wav).data.readInt16LE((2 * RATE - 1) * 2)) < 100); // faded out
  assert.equal(at(wav, 2.5), 1000); // the next clip plays alone, not summed with the cut one
});

test("an overflow too short to hear is cut but not reported", () => {
  const { trimmed } = mixClips({ clips: [{ startSec: 0, wav: tone(2.01) }, { startSec: 2, wav: tone(1) }], totalSec: 4 });
  assert.deepEqual(trimmed, []);
});

test("a clip with the wrong sample rate is rejected", () => {
  assert.throws(() => mixClips({ clips: [{ startSec: 0, wav: tone(1, 1000, 16000) }], totalSec: 2 }), /sample rate/);
});

// ---------- fit loop (fake synth: 0.1 s per character, divided by speed) ----------
const synthFor = (log = []) => async (text, speed) => {
  log.push({ text, speed });
  return { audio: Buffer.from(text), durationSec: (text.length * 0.1) / speed };
};

test("fit: a line that already fits is rendered once and never shortened", async () => {
  let shortened = 0;
  const r = await fitTiming({ text: "a".repeat(30), slotSec: 5, synth: synthFor(), shorten: async (t) => (shortened++, t) });
  assert.equal(r.tries, 1);
  assert.ok(r.fits);
  assert.equal(shortened, 0);
});

test("fit: a small overrun is fixed by speed alone, without the LLM", async () => {
  let shortened = 0;
  const r = await fitTiming({ text: "a".repeat(30), slotSec: 2.8, synth: synthFor(), shorten: async (t) => (shortened++, t) });
  assert.equal(r.tries, 2);
  assert.equal(r.speed, 1.09);
  assert.ok(r.fits);
  assert.equal(shortened, 0);
  assert.equal(r.shortened, false);
});

test("fit: a big overrun uses max speed and asks the LLM to shorten", async () => {
  const asked = [];
  const r = await fitTiming({
    text: "a".repeat(30), slotSec: 2, synth: synthFor(),
    shorten: async (t, sec) => (asked.push(sec.toFixed(2)), t.slice(0, 15)),
  });
  assert.equal(r.tries, 2);
  assert.equal(r.speed, 1.15);
  assert.ok(r.fits);
  assert.ok(r.shortened);
  assert.deepEqual(asked, ["2.61"]); // 3.0 s at speed 1, expected at 1.15
});

test("fit: stops early, without wasting a TTS call, when nothing can change", async () => {
  const log = [];
  const r = await fitTiming({ text: "a".repeat(30), slotSec: 2.4, synth: synthFor(log), shorten: async (t) => t });
  assert.equal(r.tries, 2); // speed 1, then 1.15, then no further change possible
  assert.equal(log.length, 2);
  assert.equal(r.fits, false);
  assert.ok(r.overrunPct > 0);
});

test("fit: uses at most maxTries and returns the best attempt when it never fits", async () => {
  let n = 0;
  const r = await fitTiming({
    text: "a".repeat(30), slotSec: 2, maxTries: 3,
    synth: async (t) => ({ audio: Buffer.from(t), durationSec: 5 - n * 0.01 }),
    shorten: async (t) => (n++, t.slice(0, -1)),
  });
  assert.equal(r.tries, 3);
  assert.equal(r.fits, false);
  assert.ok(r.durationSec < 5);
});

test("fit: a slot of zero is an error", async () => {
  await assert.rejects(fitTiming({ text: "a", slotSec: 0, synth: synthFor(), shorten: async (t) => t }), /longer than 0/);
});

// ---------- subtitles + small helpers ----------
test("formatTime writes SRT timestamps", () => {
  assert.equal(formatTime(3661.5), "01:01:01,500");
  assert.equal(formatTime(0), "00:00:00,000");
  assert.equal(formatTime(59.9996), "00:01:00,000");
});

test("buildSrt skips empty cues, renumbers, and never emits a blank line inside a cue", () => {
  const srt = buildSrt([
    { startSec: 0, endSec: 1, text: "a" },
    { startSec: 1, endSec: 2, text: "   " },
    { startSec: 2, endSec: 3, text: "b\n\nc" },
  ]);
  assert.equal(srt, "1\n00:00:00,000 --> 00:00:01,000\na\n\n2\n00:00:02,000 --> 00:00:03,000\nb\nc\n");
});

test("project status follows its dubs", () => {
  const s = (...x) => projectStatusFromDubs(x.map((status) => ({ status })));
  assert.equal(s("queued", "done"), "dubbing");
  assert.equal(s("running"), "dubbing");
  assert.equal(s("done", "failed"), "done");
  assert.equal(s("failed", "skipped"), "ready");
  assert.equal(s(), "ready");
});

test("translation updates are scoped to one language", () => {
  assert.deepEqual(translationSet({ text: "a", status: "done" }), {
    "translations.$[t].text": "a",
    "translations.$[t].status": "done",
  });
});

// ---------- full job on mock providers ----------
test("dub job: adapts, fits, mixes and exports one language at a time (mock providers)", dbOpts, async () => {
  await connectTestDb();
  const project = await Project.create({
    title: "t", videoPath: "unused.mp4", sourceLanguage: "auto", detectedLanguage: "hi-IN",
    targetLanguages: ["ta-IN", "mr-IN"], status: "dubbing", durationSec: 6,
    dubs: [{ language: "ta-IN", status: "queued" }, { language: "mr-IN", status: "queued" }],
  });
  const segs = await Segment.insertMany([
    { projectId: project._id, idx: 0, startSec: 0, endSec: 2, srcText: "one two three four five six seven eight", sttDone: true },
    { projectId: project._id, idx: 1, startSec: 3, endSec: 6, srcText: "hello world", sttDone: true },
  ]);
  const paths = projectPaths(project._id);
  const job = (language) => ({ attempts: 1, maxAttempts: 3, payload: { projectId: String(project._id), language } });
  const ctx = { progress: async () => {} };

  try {
    await dubHandler(job("ta-IN"), ctx);
    let p = await Project.findById(project._id);
    const ta = p.dubs.find((d) => d.language === "ta-IN");
    assert.equal(ta.status, "done");
    assert.equal(p.dubs.find((d) => d.language === "mr-IN").status, "queued");
    assert.equal(p.status, "dubbing"); // Marathi is still waiting
    await fs.access(ta.audioPath);
    assert.ok(/^1\n00:00:00,000 --> 00:00:02,000\n/.test(await fs.readFile(ta.srtPath, "utf8")));

    const s0 = await Segment.findById(segs[0]._id);
    const t = s0.translations.find((x) => x.language === "ta-IN");
    assert.equal(t.status, "done");
    assert.equal(t.isMock, true);
    assert.ok(t.audioDurationSec <= 2 * 1.03 + 1e-6, `fitted to ${t.audioDurationSec}s`);
    assert.ok(t.fitTries >= 2);
    assert.equal(s0.translations.find((x) => x.language === "mr-IN"), undefined); // other languages untouched
    assert.ok((await Version.countDocuments({ segmentId: segs[0]._id, language: "ta-IN" })) >= 2);

    await dubHandler(job("mr-IN"), ctx);
    p = await Project.findById(project._id);
    assert.equal(p.status, "done");
  } finally {
    await Version.deleteMany({ projectId: project._id });
    await Segment.deleteMany({ projectId: project._id });
    await Project.deleteOne({ _id: project._id });
    await rmQuiet(paths.tts);
    await rmQuiet(paths.outputs);
  }
});

test("start-dubbing picks pending and failed languages, never skipped or running ones", () => {
  const dubs = ["pending", "failed", "queued", "running", "done", "skipped"].map((status) => ({ language: status, status }));
  assert.deepEqual(pickDubsToStart(dubs).map((d) => d.language), ["pending", "failed"]);
  // an explicit request may re-run done or queued languages, but never skipped or running ones
  assert.deepEqual(pickDubsToStart(dubs, ["done", "queued", "skipped", "running"]).map((d) => d.language), ["queued", "done"]);
});

test("finished segments are reused on retry, but mock output is redone once real providers are on", () => {
  const ok = { status: "done", needsRender: false, isMock: false };
  assert.equal(isReusableDub(ok, { mockOk: false, audioExists: true }), true);
  assert.equal(isReusableDub(ok, { mockOk: false, audioExists: false }), false);
  assert.equal(isReusableDub({ ...ok, needsRender: true }, { mockOk: false, audioExists: true }), false);
  assert.equal(isReusableDub({ ...ok, isMock: true }, { mockOk: false, audioExists: true }), false);
  assert.equal(isReusableDub({ ...ok, isMock: true }, { mockOk: true, audioExists: true }), true);
  assert.equal(isReusableDub(undefined, { mockOk: true, audioExists: true }), false);
});

test("a changed voice makes a finished segment non-reusable", () => {
  const ok = { status: "done", needsRender: false, isMock: false, voice: "timbre-v2.5:Zahira" };
  assert.equal(isReusableDub(ok, { mockOk: false, audioExists: true, voiceKey: "timbre-v2.5:Zahira" }), true);
  assert.equal(isReusableDub(ok, { mockOk: false, audioExists: true, voiceKey: "timbre-v2.5:Ishaan" }), false);
  assert.equal(isReusableDub(ok, { mockOk: false, audioExists: true }), true); // no voice given: old behaviour
});

test("changing the voice re-voices a real line without translating it again", dbOpts, async () => {
  await connectTestDb();
  const project = await Project.create({
    title: "t", videoPath: "unused.mp4", detectedLanguage: "hi-IN", targetLanguages: ["ta-IN"], status: "dubbing", durationSec: 3,
    dubs: [{ language: "ta-IN", status: "queued" }],
  });
  const [seg] = await Segment.insertMany([{ projectId: project._id, idx: 0, startSec: 0, endSec: 3, srcText: "hello world", sttDone: true }]);
  const paths = projectPaths(project._id);
  const run = () =>
    dubHandler({ attempts: 1, maxAttempts: 3, payload: { projectId: String(project._id), language: "ta-IN" } }, { progress: async () => {} });
  const tr = async () => (await Segment.findById(seg._id)).translations.find((x) => x.language === "ta-IN");
  try {
    await run();
    let t = await tr();
    assert.match(t.text, /^\[MOCK ta-IN\]/);
    assert.equal(t.textIsMock, true);
    assert.equal(t.voice, resolveVoice("ta-IN").key);

    // Pretend a real model wrote this line, then pick a different voice.
    await Segment.updateOne(
      { _id: seg._id, "translations.language": "ta-IN" },
      { $set: { "translations.$.text": "வணக்கம்", "translations.$.textIsMock": false, "translations.$.isMock": false } }
    );
    await Project.updateOne({ _id: project._id }, { $set: { "dubs.0.status": "queued", "dubs.0.voice": "timbre-v3.0:Shivani" } });
    await run();
    t = await tr();
    assert.equal(t.text, "வணக்கம்"); // kept, not re-translated
    assert.equal(t.voice, "timbre-v3.0:Shivani");
  } finally {
    await Version.deleteMany({ projectId: project._id });
    await Segment.deleteMany({ projectId: project._id });
    await Project.deleteOne({ _id: project._id });
    await rmQuiet(paths.tts);
    await rmQuiet(paths.outputs);
  }
});