import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
process.env.MAX_VIDEO_SEC = "5"; // read by the config when it first loads (dynamic imports below)

import Project from "../src/models/Project.js";
import Segment from "../src/models/Segment.js";
import { parseOrigins } from "../src/utils/origins.js";
import { createLimiter } from "../src/middleware/rateLimit.js";
import { expireOrphanedProjects } from "../src/utils/expireOrphans.js";
import { runFfmpeg } from "../src/pipeline/ffmpeg.js";
import { connectTestDb, disconnectTestDb } from "./helpers/testDb.js";
import { rmQuiet } from "./helpers/cleanup.js";

const enabled = Boolean(process.env.TEST_MONGODB_URI && process.env.MOCK_STT === "true");
const dbOpts = { skip: !enabled && "needs TEST_MONGODB_URI and MOCK_STT=true (never spends API calls)" };
after(disconnectTestDb);

const call = (mw, ip) => {
  const res = { headers: {}, set(k, v) { this.headers[k] = v; } };
  let err = null;
  mw({ ip }, res, (e) => { err = e ?? null; });
  return { err, res };
};

test("origins: several allowed, whitespace and trailing slashes removed", () => {
  assert.deepEqual(parseOrigins("https://a.vercel.app/ , http://localhost:5173"), ["https://a.vercel.app", "http://localhost:5173"]);
  assert.deepEqual(parseOrigins(""), []);
});

test("limiter allows max requests per window, then answers 429 with Retry-After", () => {
  let t = 0;
  const mw = createLimiter({ windowMs: 1000, max: 2, now: () => t });
  assert.equal(call(mw, "a").err, null);
  assert.equal(call(mw, "a").err, null);
  const blocked = call(mw, "a");
  assert.equal(blocked.err.status, 429);
  assert.equal(blocked.res.headers["Retry-After"], "1");
  assert.equal(call(mw, "b").err, null); // another client is unaffected
  t = 1000;
  assert.equal(call(mw, "a").err, null); // a new window starts
});

test("limiter forgets expired clients so memory stays bounded", () => {
  let t = 0;
  const mw = createLimiter({ windowMs: 10, max: 5, now: () => t });
  for (let i = 0; i < 6000; i++) call(mw, "ip" + i);
  t = 100;
  call(mw, "fresh");
  assert.ok(mw.size() < 10, `size is ${mw.size()}`);
});

test("projects whose files vanished are marked expired, others are left alone", dbOpts, async () => {
  await connectTestDb();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-expire-"));
  const present = path.join(dir, "v.mp4");
  await fs.writeFile(present, "x");
  const mk = (title, videoPath, status) => Project.create({ title, videoPath, targetLanguages: ["ta-IN"], status });
  const gone = await mk("gone", path.join(dir, "nope.mp4"), "ready");
  const here = await mk("here", present, "ready");
  const failed = await mk("failed", path.join(dir, "nope2.mp4"), "failed");
  try {
    await expireOrphanedProjects();
    const status = async (p) => (await Project.findById(p._id)).status;
    assert.equal(await status(gone), "expired");
    assert.match((await Project.findById(gone._id)).error, /Upload the video again/);
    assert.equal(await status(here), "ready");
    assert.equal(await status(failed), "failed");
  } finally {
    await Project.deleteMany({ _id: { $in: [gone._id, here._id, failed._id] } });
    await rmQuiet(dir);
  }
});

test("a video longer than the limit is rejected before any speech call is made", dbOpts, async () => {
  await connectTestDb();
  const { ingestHandler } = await import("../src/jobs/ingest.job.js");
  const { projectPaths } = await import("../src/utils/files.js");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "reach-cap-"));
  let project;
  try {
    const video = path.join(dir, "long.mp4");
    await runFfmpeg([
      "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
      "-f", "lavfi", "-i", "color=c=black:s=64x64:r=10:d=6",
      "-c:v", "mpeg4", "-c:a", "aac", "-shortest", video,
    ]);
    project = await Project.create({ title: "t", videoPath: video, sourceLanguage: "hi-IN", targetLanguages: ["ta-IN"] });
    const job = { attempts: 1, maxAttempts: 3, payload: { projectId: String(project._id) } };
    await assert.rejects(ingestHandler(job, { progress: async () => {} }), /accepts videos up to 5 s/);
    assert.equal((await Project.findById(project._id)).status, "failed");
    assert.equal(await Segment.countDocuments({ projectId: project._id }), 0);
  } finally {
    if (project) {
      await Project.deleteOne({ _id: project._id });
      await rmQuiet(projectPaths(project._id).temp);
    }
    await rmQuiet(dir);
  }
});