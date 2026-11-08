import os from "node:os";
import { randomUUID } from "node:crypto";
import Job from "../models/Job.js";

const workerId = `${os.hostname()}:${process.pid}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Throw this from a handler when retrying cannot help (bad audio, bad input). No retry, no wasted API calls.
export class PermanentJobError extends Error {
  constructor(message) { super(message); this.name = "PermanentJobError"; }
}

export const retryDelayMs = (attempt, base = 5000, cap = 120000) =>
  Math.min(cap, base * 2 ** (attempt - 1));

const LOCK_FIELDS = { lockedAt: "", lockedBy: "", lockToken: "" };
const RELEASE_FIELDS = { ...LOCK_FIELDS, dedupeKey: "" };

export async function enqueue(type, payload = {}, { maxAttempts = 3, dedupeKey, delayMs = 0 } = {}) {
  try {
    return await Job.create({ type, payload, maxAttempts, dedupeKey, runAt: new Date(Date.now() + delayMs) });
  } catch (err) {
    if (err.code === 11000 && dedupeKey) return Job.findOne({ dedupeKey }); // already pending: return it
    throw err;
  }
}

// Atomic claim: two workers can never get the same job.
export function claim(types) {
  return Job.findOneAndUpdate(
    { status: "waiting", runAt: { $lte: new Date() }, type: { $in: types } },
    {
      $set: { status: "active", lockedAt: new Date(), lockedBy: workerId, lockToken: randomUUID() },
      $inc: { attempts: 1 },
    },
    { sort: { runAt: 1, createdAt: 1 }, returnDocument: "after" }
  );
}

const owned = (job) => ({ _id: job._id, status: "active", lockToken: job.lockToken });

export function complete(job, result = {}) {
  return Job.updateOne(owned(job), {
    $set: { status: "completed", result, progress: 100, finishedAt: new Date() },
    $unset: RELEASE_FIELDS,
  });
}

export function fail(job, err) {
  const message = String(err?.message ?? err).slice(0, 2000);
  const final = err instanceof PermanentJobError || job.attempts >= job.maxAttempts;
  if (final) {
    return Job.updateOne(owned(job), {
      $set: { status: "failed", error: message, finishedAt: new Date() },
      $unset: RELEASE_FIELDS,
    });
  }
  return Job.updateOne(owned(job), {
    $set: { status: "waiting", error: message, runAt: new Date(Date.now() + retryDelayMs(job.attempts)) },
    $unset: LOCK_FIELDS,
  });
}

const setProgress = (job, pct) =>
  Job.updateOne({ _id: job._id, lockToken: job.lockToken }, { $set: { progress: pct, lockedAt: new Date() } });
const touch = (job) =>
  Job.updateOne({ _id: job._id, lockToken: job.lockToken }, { $set: { lockedAt: new Date() } });

// Jobs left "active" by a crashed or redeployed process: retry them, or fail them if attempts ran out.
export async function recoverStuck(lockTimeoutMs = 120000) {
  const stale = { status: "active", lockedAt: { $lt: new Date(Date.now() - lockTimeoutMs) } };
  const retried = await Job.updateMany(
    { ...stale, $expr: { $lt: ["$attempts", "$maxAttempts"] } },
    { $set: { status: "waiting", runAt: new Date() }, $unset: LOCK_FIELDS }
  );
  const failed = await Job.updateMany(
    { ...stale, $expr: { $gte: ["$attempts", "$maxAttempts"] } },
    { $set: { status: "failed", error: "Worker stopped before the job finished", finishedAt: new Date() }, $unset: RELEASE_FIELDS }
  );
  return retried.modifiedCount + failed.modifiedCount;
}

const handlers = new Map();
export const registerHandler = (type, fn) => handlers.set(type, fn);

export function startWorker({ concurrency = 1, pollMs = 2000, lockTimeoutMs = 120000 } = {}) {
  let stopped = false;
  let polling = false;
  let active = 0;
  let timer = null;

  const schedule = (ms) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(tick, ms);
  };

  async function runJob(job) {
    const beat = setInterval(() => touch(job).catch(() => {}), lockTimeoutMs / 4); // keeps long jobs "alive"
    try {
      const handler = handlers.get(job.type);
      const result = await handler(job, { progress: (pct) => setProgress(job, pct) });
      await complete(job, result);
    } catch (err) {
      console.error(`[queue] ${job.type} ${job._id} attempt ${job.attempts}/${job.maxAttempts} failed: ${err.message}`);
      await fail(job, err).catch((e) => console.error("[queue] could not record failure:", e.message));
    } finally {
      clearInterval(beat);
      active--;
      schedule(0);
    }
  }

  async function tick() {
    if (stopped || polling) return;
    polling = true;
    try {
      while (!stopped && active < concurrency) {
        const job = await claim([...handlers.keys()]);
        if (!job) break;
        active++;
        void runJob(job);
      }
    } catch (err) {
      console.error("[queue] poll failed:", err.message);
    } finally {
      polling = false;
      schedule(pollMs);
    }
  }

  const sweep = () =>
    recoverStuck(lockTimeoutMs)
      .then((n) => n && console.log(`[queue] recovered ${n} stuck job(s)`))
      .catch((e) => console.error("[queue] recover failed:", e.message));
  sweep();
  const sweepTimer = setInterval(sweep, 30000);
  schedule(0);

  return {
    async stop(timeoutMs = 10000) {
      stopped = true;
      clearTimeout(timer);
      clearInterval(sweepTimer);
      const t0 = Date.now();
      while (active > 0 && Date.now() - t0 < timeoutMs) await sleep(200);
    },
  };
}