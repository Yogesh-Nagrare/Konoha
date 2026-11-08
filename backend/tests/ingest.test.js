import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import env from "../src/config/env.js";
import Project from "../src/models/Project.js";
import Segment from "../src/models/Segment.js";
import { ingestHandler } from "../src/jobs/ingest.job.js";
import { runFfmpeg } from "../src/pipeline/ffmpeg.js";
import { planCleanup } from "../src/pipeline/segmentPlan.js";
import { parseTargets } from "../src/utils/parse.js";
import { publicProject, publicSegment } from "../src/utils/views.js";
import { projectPaths } from "../src/utils/files.js";
import { connectTestDb, disconnectTestDb } from "./helpers/testDb.js";
import { rmQuiet } from "./helpers/cleanup.js";

// These need a database AND mock STT, so this file can never spend a Gnani call.
const enabled = Boolean(process.env.TEST_MONGODB_URI && env.MOCK_STT);
const dbOpts = { skip: !enabled && "needs TEST_MONGODB_URI and MOCK_STT=true (never spends API calls)" };

after(disconnectTestDb);

test("parseTargets accepts an array, a JSON string and a comma list", () => {
  assert.deepEqual(parseTargets(["ta-IN"]), ["ta-IN"]);
  assert.deepEqual(parseTargets('["ta-IN","mr-IN"]'), ["ta-IN", "mr-IN"]);
  assert.deepEqual(parseTargets("ta-IN, mr-IN"), ["ta-IN", "mr-IN"]);
  assert.deepEqual(parseTargets(undefined), []);
});

test("parseTargets rejects broken JSON", () => {
  assert.throws(() => parseTargets("[ta"), /valid JSON/);
});

test("planCleanup drops empty segments and renumbers without collisions", () => {
  const segs = ["a", "", "c", "  ", "e"].map((t, i) => ({ _id: "id" + i, idx: i, srcText: t }));
  const plan = planCleanup(segs);
  assert.deepEqual(plan.removeIds, ["id1", "id3"]);
  assert.deepEqual(plan.renumber, [{ id: "id2", idx: 1 }, { id: "id4", idx: 2 }]);
  assert.equal(plan.keepCount, 3);
});

test("planCleanup does nothing when every segment has text", () => {
  const plan = planCleanup([{ _id: "a", idx: 0, srcText: "x" }, { _id: "b", idx: 1, srcText: "y" }]);
  assert.deepEqual(plan, { removeIds: [], renumber: [], keepCount: 2 });
});

test("public views never expose server file paths", () => {
  const p = publicProject({
    _id: "1", title: "t", targetLanguages: ["ta-IN"], videoPath: "C:\\secret\\v.mp4", audioPath: "C:\\x.wav",
    dubs: [{ language: "ta-IN", status: "done", audioPath: "C:\\y.wav", srtPath: "C:\\z.srt" }],
  });
  const s = publicSegment({
    _id: "2", idx: 0, startSec: 0, endSec: 1.5, srcText: "a", clipPath: "C:\\c.wav",
    translations: [{ language: "ta-IN", text: "b", audioPath: "C:\\d.wav" }],
  });
  assert.ok(!JSON.stringify([p, s]).includes("C:"));
  assert.equal(p.dubs[0].hasAudio, true);
  assert.equal(s.translations[0].hasAudio, true);
  assert.equal(s.slotSec, 1.5);
});

test("ingest: video in, segments and per-language dubs out (mock STT)", dbOpts, async () => {
  await connectTestDb();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-ingest-"));
  let project;
  try {
    const video = path.join(dir, "clip.mp4");
    await runFfmpeg([
      "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
      "-f", "lavfi", "-i", "color=c=black:s=64x64:r=10:d=6",
      "-af", "volume=enable='between(t,2,3)':volume=0",
      "-c:v", "mpeg4", "-c:a", "aac", "-shortest", video,
    ]);
    project = await Project.create({ title: "t", videoPath: video, sourceLanguage: "auto", targetLanguages: ["ta-IN", "hi-IN"] });

    const job = { attempts: 1, maxAttempts: 3, payload: { projectId: String(project._id) } };
    const result = await ingestHandler(job, { progress: async () => {} });

    const done = await Project.findById(project._id);
    const segs = await Segment.find({ projectId: project._id }).sort({ idx: 1 });
    assert.equal(done.status, "ready");
    assert.equal(result.segments, 2);
    assert.equal(segs.length, 2);
    assert.ok(segs.every((s) => s.srcIsMock && s.sttDone));
    assert.equal(done.detectedLanguage, "hi-IN"); // the mock STT always claims Hindi
    assert.deepEqual(done.dubs.map((d) => [d.language, d.status]), [["ta-IN", "pending"], ["hi-IN", "skipped"]]);
  } finally {
    if (project) {
      await Segment.deleteMany({ projectId: project._id });
      await Project.deleteOne({ _id: project._id });
      await rmQuiet(projectPaths(project._id).temp);    
    }
      await rmQuiet(dir);  
    }
});

test("ingest: a missing video file marks the project failed with a clear message", dbOpts, async () => {
  await connectTestDb();
  const project = await Project.create({ title: "t", videoPath: path.join(os.tmpdir(), "nope.mp4"), targetLanguages: ["ta-IN"] });
  try {
    const job = { attempts: 1, maxAttempts: 3, payload: { projectId: String(project._id) } };
    await assert.rejects(ingestHandler(job, { progress: async () => {} }), /upload it again/);
    const after = await Project.findById(project._id);
    assert.equal(after.status, "failed");
    assert.match(after.error, /upload it again/);
  } finally {
    await Project.deleteOne({ _id: project._id });
  }
});