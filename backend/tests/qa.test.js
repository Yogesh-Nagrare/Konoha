import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import env from "../src/config/env.js";
import Project from "../src/models/Project.js";
import Segment from "../src/models/Segment.js";
import Version from "../src/models/Version.js";
import Score from "../src/models/Score.js";
import { dubHandler } from "../src/jobs/dub.job.js";
import { normalizeForCompare, similarity, overrunPct, timingScore, combineScores } from "../src/pipeline/scoreQuality.js";
import { measure } from "../src/pipeline/qaRun.js";
import { editTranslationText, rerenderSegment } from "../src/pipeline/editSegment.js";
import { withLock } from "../src/utils/mutex.js";
import { projectPaths } from "../src/utils/files.js";
import { connectTestDb, disconnectTestDb } from "./helpers/testDb.js";
import { rmQuiet } from "./helpers/cleanup.js";

const enabled = Boolean(process.env.TEST_MONGODB_URI && env.MOCK_TTS && env.LLM_PROVIDER === "mock");
const dbOpts = { skip: !enabled && "needs TEST_MONGODB_URI, MOCK_TTS=true and LLM_PROVIDER=mock (never spends API calls)" };
after(disconnectTestDb);

const TAMIL = "வணக்கம் நண்பர்களே";

// ---------- scoring maths ----------
test("normalize ignores case, punctuation, danda and extra spaces", () => {
  assert.equal(normalizeForCompare("  Hello,   WORLD! "), "hello world");
  assert.equal(normalizeForCompare("नमस्ते, दोस्तों।"), "नमस्ते दोस्तों");
});

test("similarity: identical, one edit, nothing in common, and empty cases", () => {
  assert.equal(similarity(TAMIL, TAMIL + "."), 1);
  assert.equal(similarity("abcdefghij", "abcdefghix"), 0.9);
  assert.ok(similarity("abcdef", "uvwxyz") < 0.3);
  assert.equal(similarity("abc", ""), 0);
  assert.equal(similarity("", ""), null);
});

test("overrun and timing score follow the documented curve", () => {
  assert.equal(overrunPct(2.5, 2), 25);
  assert.equal(overrunPct(1.5, 2), 0);
  assert.equal(timingScore(3), 1);
  assert.equal(timingScore(16.5), 0.5);
  assert.equal(timingScore(30), 0);
  assert.equal(timingScore(100), 0);
});

test("final score is the worse of timing and similarity, and says why it flagged", () => {
  const a = combineScores({ overrunPct: 0, similarity: 0.5, threshold: 0.7 });
  assert.equal(a.finalScore, 0.5);
  assert.ok(a.flagged);
  assert.match(a.reasons[0], /50%/);

  const b = combineScores({ overrunPct: 20, similarity: 1, threshold: 0.7 });
  assert.ok(b.flagged);
  assert.match(b.reasons[0], /20% longer/);

  const c = combineScores({ overrunPct: 0, similarity: 0.7, threshold: 0.7 });
  assert.equal(c.flagged, false); // exactly at the threshold is not flagged
  assert.deepEqual(c.reasons, []);
});

test("without a similarity the score is timing only and marked partial", () => {
  const r = combineScores({ overrunPct: 0, similarity: null, threshold: 0.7 });
  assert.equal(r.partial, true);
  assert.equal(r.finalScore, 1);
});

// ---------- measure (fake transcriber, no network) ----------
const base = { audioPath: "x.wav", text: "hello world", language: "en-IN", slotSec: 2, durationSec: 2, threshold: 0.7, backTranscribe: true };

test("measure compares the spoken audio with the text", async () => {
  const r = await measure({ ...base, transcribeFn: async () => ({ text: "Hello, world!", mock: false }) });
  assert.equal(r.similarity, 1);
  assert.equal(r.backTranscript, "Hello, world!");
  assert.equal(r.partial, false);
  assert.equal(r.flagged, false);
});

test("measure never invents a similarity from a mock transcription", async () => {
  const r = await measure({ ...base, transcribeFn: async () => ({ text: "[MOCK] x", mock: true }) });
  assert.equal(r.similarity, null);
  assert.equal(r.isMock, true);
  assert.equal(r.partial, true);
  assert.match(r.note, /[Mm]ock/);
});

test("measure survives a failed transcription and reports the error", async () => {
  const boom = Object.assign(new Error("boom"), { status: 402 });
  const r = await measure({ ...base, transcribeFn: async () => { throw boom; } });
  assert.equal(r.error, boom);
  assert.equal(r.similarity, null);
  assert.match(r.note, /failed: boom/);
  assert.equal(r.partial, true);
});

test("measure skips long clips and disabled checks without calling the transcriber", async () => {
  let calls = 0;
  const transcribeFn = async () => { calls++; return { text: "x", mock: false }; };
  const long = await measure({ ...base, durationSec: 30, transcribeFn });
  assert.match(long.note, /Too long/);
  assert.ok(long.flagged); // 30 s in a 2 s slot is a huge overrun
  const off = await measure({ ...base, backTranscribe: false, skipReason: "off", transcribeFn });
  assert.equal(off.note, "off");
  assert.equal(calls, 0);
});

// ---------- lock + validation ----------
test("withLock runs same-key tasks one at a time, in order", async () => {
  const log = [];
  const task = (name, ms) => () =>
    new Promise((resolve) => {
      log.push("start " + name);
      setTimeout(() => { log.push("end " + name); resolve(name); }, ms);
    });
  const [a, b] = await Promise.all([withLock("k", task("a", 30)), withLock("k", task("b", 1))]);
  assert.deepEqual(log, ["start a", "end a", "start b", "end b"]);
  assert.deepEqual([a, b], ["a", "b"]);
});

test("a failing locked task does not block the next one, and other keys run in parallel", async () => {
  const bad = withLock("k2", async () => { throw new Error("x"); });
  const good = withLock("k2", async () => "ok");
  await assert.rejects(bad, /x/);
  assert.equal(await good, "ok");

  const log = [];
  await Promise.all([
    withLock("p", () => new Promise((r) => setTimeout(() => { log.push("p"); r(); }, 30))),
    withLock("q", async () => { log.push("q"); }),
  ]);
  assert.deepEqual(log, ["q", "p"]);
});

test("empty and oversized edits are rejected before touching the database", async () => {
  const args = { projectId: "x", segmentId: "y", language: "ta-IN" };
  await assert.rejects(editTranslationText({ ...args, text: "   " }), (e) => e.status === 400);
  await assert.rejects(editTranslationText({ ...args, text: "a".repeat(1001) }), (e) => e.status === 400);
  await assert.rejects(editTranslationText({ ...args, text: 42 }), (e) => e.status === 400);
});

// ---------- database + full flow (mock providers) ----------
test("edit then re-render: human text kept, audio re-fitted, mix and score refreshed", dbOpts, async () => {
  await connectTestDb();
  const project = await Project.create({
    title: "t", videoPath: "unused.mp4", sourceLanguage: "auto", detectedLanguage: "hi-IN",
    targetLanguages: ["ta-IN"], status: "dubbing", durationSec: 6,
    dubs: [{ language: "ta-IN", status: "queued" }],
  });
  const segs = await Segment.insertMany([
    { projectId: project._id, idx: 0, startSec: 0, endSec: 2, srcText: "one two three four five six seven eight", sttDone: true },
    { projectId: project._id, idx: 1, startSec: 3, endSec: 6, srcText: "hello world", sttDone: true },
  ]);
  const paths = projectPaths(project._id);
  const ids = { projectId: String(project._id), segmentId: String(segs[0]._id), language: "ta-IN" };
  const tr = async () => (await Segment.findById(segs[0]._id)).translations.find((x) => x.language === "ta-IN");

  try {
    await dubHandler({ attempts: 1, maxAttempts: 3, payload: { projectId: ids.projectId, language: "ta-IN" } }, { progress: async () => {} });

    const scores = await Score.find({ projectId: project._id, language: "ta-IN" });
    assert.equal(scores.length, 2);
    assert.ok(scores.every((s) => s.partial && s.similarity == null && s.note)); // mock TTS: nothing real to transcribe
    assert.equal(typeof (await Project.findById(project._id)).dubs[0].avgScore, "number");

    const longText = Array(30).fill("a").join(" ");
    const edit = await editTranslationText({ ...ids, text: longText });
    assert.equal(edit.changed, true);
    assert.equal(edit.scriptWarning, true); // Latin letters in a Tamil line
    let t = await tr();
    assert.equal(t.edited, true);
    assert.equal(t.needsRender, true);
    assert.equal(t.text, longText);
    assert.equal(await Version.countDocuments({ segmentId: segs[0]._id, source: "user" }), 1);
    assert.equal((await editTranslationText({ ...ids, text: longText })).changed, false);

    // Re-render without auto-shorten: the human wording is kept and the overrun is flagged.
    const r1 = await rerenderSegment(ids);
    t = await tr();
    assert.equal(t.text, longText);
    assert.equal(t.needsRender, false);
    assert.equal(r1.flagged, true);
    assert.match(t.flagReason, /longer/);

    // Re-render with auto-shorten: the line is shortened to fit.
    const r2 = await rerenderSegment({ ...ids, autoShorten: true });
    t = await tr();
    assert.ok(t.text.length < longText.length);
    assert.ok(t.audioDurationSec <= 2 * 1.03 + 1e-6, `fitted to ${t.audioDurationSec}s`);
    assert.equal(r2.flagged, false);
    assert.ok((await Version.countDocuments({ segmentId: segs[0]._id, source: "shorten" })) >= 1);
    await fs.access((await Project.findById(project._id)).dubs[0].audioPath);
  } finally {
    await Score.deleteMany({ projectId: project._id });
    await Version.deleteMany({ projectId: project._id });
    await Segment.deleteMany({ projectId: project._id });
    await Project.deleteOne({ _id: project._id });
    await rmQuiet(paths.tts);
    await rmQuiet(paths.outputs);
  }
});

test("editing and re-rendering are refused while that language is being dubbed", dbOpts, async () => {
  await connectTestDb();
  const project = await Project.create({
    title: "t", videoPath: "u.mp4", detectedLanguage: "hi-IN", targetLanguages: ["ta-IN"],
    dubs: [{ language: "ta-IN", status: "running" }],
  });
  const [seg] = await Segment.insertMany([
    { projectId: project._id, idx: 0, startSec: 0, endSec: 2, srcText: "x", translations: [{ language: "ta-IN", text: "y", status: "done" }] },
  ]);
  const ids = { projectId: String(project._id), segmentId: String(seg._id), language: "ta-IN" };
  try {
    await assert.rejects(editTranslationText({ ...ids, text: "z" }), (e) => e.status === 409);
    await assert.rejects(rerenderSegment(ids), (e) => e.status === 409);
  } finally {
    await Segment.deleteMany({ projectId: project._id });
    await Project.deleteOne({ _id: project._id });
  }
});