import test, { after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Job from "../src/models/Job.js";
import { enqueue, claim, complete, fail, recoverStuck, retryDelayMs, PermanentJobError } from "../src/jobs/queue.js";
import { connectTestDb, disconnectTestDb } from "./helpers/testDb.js";

const T = "test:queue";
const opts = { skip: !process.env.TEST_MONGODB_URI && "set TEST_MONGODB_URI (a separate database) to run" };

async function ready() {
  await connectTestDb();
  await Job.init();
  await Job.deleteMany({ type: T });
}

after(async () => {
  if (mongoose.connection.readyState === 1) await Job.deleteMany({ type: T });
  await disconnectTestDb();
});

test("retry delay doubles and is capped", () => {
  assert.equal(retryDelayMs(1), 5000);
  assert.equal(retryDelayMs(2), 10000);
  assert.equal(retryDelayMs(20), 120000);
});

test("dedupeKey returns the existing job instead of a duplicate", opts, async () => {
  await ready();
  const a = await enqueue(T, {}, { dedupeKey: "p1:mr-IN" });
  const b = await enqueue(T, {}, { dedupeKey: "p1:mr-IN" });
  assert.equal(String(a._id), String(b._id));
  assert.equal(await Job.countDocuments({ type: T }), 1);
});

test("claim then complete", opts, async () => {
  await ready();
  await enqueue(T, { n: 1 });
  const job = await claim([T]);
  assert.equal(job.status, "active");
  assert.equal(job.attempts, 1);
  assert.equal(await claim([T]), null); // nothing else waiting
  await complete(job, { ok: true });
  assert.equal((await Job.findById(job._id)).status, "completed");
});

test("failure retries after a delay, then fails for good", opts, async () => {
  await ready();
  await enqueue(T, {}, { maxAttempts: 2 });
  let job = await claim([T]);
  await fail(job, new Error("boom"));
  let doc = await Job.findById(job._id);
  assert.equal(doc.status, "waiting");
  assert.ok(doc.runAt > new Date());
  assert.equal(await claim([T]), null); // not due yet
  await Job.updateOne({ _id: job._id }, { runAt: new Date() });
  job = await claim([T]);
  await fail(job, new Error("boom again"));
  doc = await Job.findById(job._id);
  assert.equal(doc.status, "failed");
  assert.equal(doc.error, "boom again");
});

test("permanent errors are never retried", opts, async () => {
  await ready();
  await enqueue(T, {}, { maxAttempts: 5 });
  const job = await claim([T]);
  await fail(job, new PermanentJobError("bad audio"));
  assert.equal((await Job.findById(job._id)).status, "failed");
});

test("a stale lock is recovered and the old owner can no longer finish the job", opts, async () => {
  await ready();
  await enqueue(T, {});
  const job = await claim([T]);
  await Job.updateOne({ _id: job._id }, { lockedAt: new Date(Date.now() - 10 * 60 * 1000) });
  assert.ok((await recoverStuck(120000)) >= 1);
  assert.equal((await Job.findById(job._id)).status, "waiting");
  await complete(job, {}); // stale token, must be ignored
  assert.equal((await Job.findById(job._id)).status, "waiting");
});