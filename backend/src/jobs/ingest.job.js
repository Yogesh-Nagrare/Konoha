import fs from "node:fs/promises";
import path from "node:path";
import pLimit from "p-limit";
import env from "../config/env.js";
import Project from "../models/Project.js";
import Segment from "../models/Segment.js";
import { PermanentJobError } from "./queue.js";
import { publish } from "./events.js";
import { extractAudio } from "../pipeline/extractAudio.js";
import { splitAudio } from "../pipeline/splitSegments.js";
import { planCleanup } from "../pipeline/segmentPlan.js";
import { transcribe } from "../providers/speechToText/index.js";
import { AUTO, majorityLanguage } from "../providers/languages.js";
import { projectPaths } from "../utils/files.js";
import { describeError } from "../utils/describeError.js";

const exists = (p) => fs.access(p).then(() => true, () => false);

async function prepareSegments(project, paths) {
  // A retry after partial progress keeps finished transcripts, so no Gnani call is repeated.
  const existing = await Segment.find({ projectId: project._id });
  if (existing.length) {
    const present = await Promise.all(existing.map((s) => (s.clipPath ? exists(s.clipPath) : false)));
    if (present.every(Boolean)) return;
    await Segment.deleteMany({ projectId: project._id }); // clips are gone (disk reset): start over
  }

  if (!(await exists(project.videoPath))) {
    throw new PermanentJobError("The uploaded video is no longer on the server (its disk was reset). Please upload it again.");
  }

  let audio;
  try {
    audio = await extractAudio(project.videoPath, path.join(paths.temp, "audio.wav"));
  } catch (err) {
    if (/no audio track/i.test(err.message)) throw new PermanentJobError(err.message);
    throw err;
  }
  if (audio.durationSec > env.MAX_VIDEO_SEC) {
    throw new PermanentJobError(
      `This video is ${Math.round(audio.durationSec)} s long. This server accepts videos up to ${env.MAX_VIDEO_SEC} s.`
    );
  }
  const parts = await splitAudio({
    wavPath: audio.wavPath,
    outDir: paths.segments,
    noiseDb: env.SILENCE_DB,
    minSilenceSec: env.MIN_SILENCE_SEC,
    maxLen: env.MAX_SEGMENT_SEC,
  });
  if (parts.length === 0) throw new PermanentJobError("No speech was found in this video.");

  await Segment.insertMany(
    parts.map((p) => ({ projectId: project._id, idx: p.idx, startSec: p.startSec, endSec: p.endSec, clipPath: p.clipPath }))
  );
  await Project.updateOne({ _id: project._id }, { audioPath: audio.wavPath, durationSec: audio.durationSec });
}

async function runIngest(projectId, ctx) {
  const project = await Project.findById(projectId);
  if (!project) throw new PermanentJobError("Project not found.");
  const paths = projectPaths(project._id);

  await Project.updateOne({ _id: project._id }, { status: "ingesting", $unset: { error: "" } });
  publish(projectId, { type: "status", status: "ingesting" });
  await ctx.progress(5);

  await prepareSegments(project, paths);
  await ctx.progress(15);

  const total = await Segment.countDocuments({ projectId: project._id });
  const pending = await Segment.find({ projectId: project._id, sttDone: false }).sort({ idx: 1 });
  let done = total - pending.length;
  let failure = null;
  const limit = pLimit(env.DUB_CONCURRENCY);

  await Promise.all(
    pending.map((seg) =>
      limit(async () => {
        if (failure) return; // after the first failure, spend no more API calls
        try {
          const out = await transcribe({ filePath: seg.clipPath, language: project.sourceLanguage });
          seg.srcText = out.text;
          seg.srcIsMock = out.mock;
          seg.srcLanguage = out.language ?? undefined;
          seg.sttDone = true;
          await seg.save();
          done++;
          const percent = 15 + Math.round((80 * done) / total);
          await ctx.progress(percent);
          publish(projectId, { type: "progress", stage: "transcribing", done, total, percent });
        } catch (err) {
          failure = failure ?? err;
        }
      })
    )
  );

  if (failure) {
    // 4xx from Gnani (bad key, no credit, bad audio) will not fix itself: don't retry. 429 and 5xx do retry.
    const s = failure.status;
    if (s >= 400 && s < 500 && s !== 429) throw new PermanentJobError(describeError(failure));
    throw failure;
  }

  const segs = await Segment.find({ projectId: project._id }).sort({ idx: 1 });

  let detected = project.sourceLanguage;
  if (detected === AUTO) {
    detected = majorityLanguage(segs.map((s) => s.srcLanguage));
    if (!detected) {
      throw new PermanentJobError("Could not detect the spoken language. Choose the source language and upload again.");
    }
  }

  const plan = planCleanup(segs);
  if (plan.keepCount === 0) throw new PermanentJobError("No speech could be recognised in this video.");
  if (plan.removeIds.length) await Segment.deleteMany({ _id: { $in: plan.removeIds } });
  if (plan.renumber.length) {
    await Segment.bulkWrite(
      plan.renumber.map((r) => ({ updateOne: { filter: { _id: r.id }, update: { $set: { idx: r.idx } } } })),
      { ordered: true }
    );
  }

  const dubs = project.targetLanguages.map((language) => ({
    language,
    status: language === detected ? "skipped" : "pending", // a language equal to the source needs no dub
    progress: 0,
  }));
  await Project.updateOne({ _id: project._id }, { status: "ready", detectedLanguage: detected, dubs });
  publish(projectId, { type: "status", status: "ready", detectedLanguage: detected, dubs });

  return { segments: plan.keepCount, detectedLanguage: detected };
}

export async function ingestHandler(job, ctx) {
  const { projectId } = job.payload;
  try {
    return await runIngest(projectId, ctx);
  } catch (err) {
    const final = err instanceof PermanentJobError || job.attempts >= job.maxAttempts;
    if (final) {
      await Project.updateOne({ _id: projectId }, { status: "failed", error: describeError(err) }).catch(() => {});
      publish(projectId, { type: "failed", stage: "ingest", error: describeError(err) });
    } else {
      publish(projectId, { type: "retrying", stage: "ingest", error: describeError(err) });
    }
    throw err;
  }
}