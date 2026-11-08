import fs from "node:fs/promises";
import path from "node:path";
import pLimit from "p-limit";
import env from "../config/env.js";
import Project from "../models/Project.js";
import Segment from "../models/Segment.js";
import { PermanentJobError } from "./queue.js";
import { publish } from "./events.js";
import { resolveVoice } from "../providers/voices.js";
import { dubSegment } from "../pipeline/dubSegment.js";
import { assembleDub } from "../pipeline/assembleDub.js";
import { scoreAndSave, refreshAvgScore, qaSettings, TRIM_REASON } from "../pipeline/qaRun.js";
import { updateTranslation } from "../utils/segmentStore.js";
import { setDub, refreshProjectStatus } from "../utils/projectStore.js";
import { projectPaths } from "../utils/files.js";
import { describeError } from "../utils/describeError.js";

export { projectStatusFromDubs } from "../utils/projectStore.js";

// A finished segment is reused on retry, except mock output once real providers are on, or when edited since.
export function isReusableDub(t, { mockOk, audioExists, voiceKey }) {
     if (!t || t.status !== "done" || t.needsRender || !audioExists) return false;
     if (t.isMock && !mockOk) return false;
     if (voiceKey && t.voice !== voiceKey) return false; // the chosen voice changed: re-voice this line
     return true;
}

const exists = (p) => fs.access(p).then(() => true, () => false);

// 4xx from a provider (bad key, no credit, bad input) won't fix itself: stop retrying. 429 and 5xx do retry.
function classify(err) {
  const s = err?.status;
  if (err instanceof PermanentJobError) return err;
  if (s >= 400 && s < 500 && s !== 429) return new PermanentJobError(describeError(err));
  return err;
}

async function runDub(projectId, language, ctx) {
  const project = await Project.findById(projectId);
  if (!project) throw new PermanentJobError("Project not found.");
  const dub = project.dubs.find((d) => d.language === language);
  if (!dub) throw new PermanentJobError(`${language} is not a target language of this project.`);
  if (dub.status === "skipped") return { skipped: true };

  const sourceLang = project.detectedLanguage || project.sourceLanguage;
  if (!sourceLang || sourceLang === "auto") throw new PermanentJobError("The source language is unknown: transcription has not finished.");
  if (sourceLang === language) throw new PermanentJobError("The target language is the same as the source.");

  const segments = await Segment.find({ projectId: project._id }).sort({ idx: 1 });
  if (!segments.length) throw new PermanentJobError("This project has no segments.");

  await setDub(projectId, language, { status: "running", progress: 0, error: null });
  publish(projectId, { type: "status", status: "dubbing", language });

  const paths = projectPaths(project._id);
  const segDir = path.join(paths.tts, language);
  await fs.mkdir(segDir, { recursive: true });
  const voice = resolveVoice(language, dub.voice);
  const total = segments.length;
  let done = 0;
  let failure = null;
  const limit = pLimit(env.DUB_CONCURRENCY);

  const report = async () => {
    const percent = Math.round((85 * done) / total); // 85-100%: mix, then QA
    await ctx.progress(percent);
    await setDub(projectId, language, { progress: percent });
    publish(projectId, { type: "progress", stage: "dubbing", language, done, total, percent });
  };

  const mockOk = env.MOCK_TTS && env.LLM_PROVIDER === "mock";
  const isDone = async (seg) => {
    const t = seg.translations.find((x) => x.language === language);
      return isReusableDub(t, { mockOk, audioExists: Boolean(t?.audioPath) && (await exists(t.audioPath)), voiceKey: voice.key });
  };

  for (const seg of segments) if (await isDone(seg)) done++;
  await report();

  await Promise.all(
    segments.map((seg) =>
      limit(async () => {
        if (await isDone(seg)) return;
        if (failure) return; // after the first failure, spend no more API calls
        try {
          await dubSegment({ projectId, seg, language, sourceLang, voice, segDir, maxTries: env.MAX_FIT_TRIES });
          done++;
          await report();
        } catch (err) {
          failure = failure ?? classify(err);
          await updateTranslation(seg._id, language, { status: "failed", error: String(err.message).slice(0, 500) }).catch(() => {});
        }
      })
    )
  );
  if (failure) throw failure;

  const assembled = await assembleDub({ project, language });
  await setDub(projectId, language, { audioPath: assembled.audioPath, srtPath: assembled.srtPath, progress: 90 });
  await ctx.progress(90);

  // QA: score every segment. A failed back-transcription never fails the dub; it makes that score timing-only.
  const trimmed = new Set(assembled.trimmedIdx);
  const qa = qaSettings();
  const fresh = await Segment.find({ projectId: project._id }).sort({ idx: 1 });
  let qaError = null;
  let flagged = 0;
  for (let i = 0; i < fresh.length; i++) {
    const seg = fresh[i];
    const translation = seg.translations.find((x) => x.language === language);
    const r = await scoreAndSave({
      projectId,
      seg,
      language,
      translation,
      threshold: env.QA_FLAG_THRESHOLD,
      backTranscribe: qa.backTranscribe && !qaError,
      skipReason: qaError ? "Skipped after an earlier back-transcription failure" : qa.skipReason,
      extraReasons: trimmed.has(seg.idx) ? [TRIM_REASON] : [],
    });
    if (r.error && !qaError) qaError = r.error; // stop spending calls after the first failure
    if (r.flagged) flagged++;
    const percent = 90 + Math.round((9 * (i + 1)) / fresh.length);
    await ctx.progress(percent);
    publish(projectId, { type: "progress", stage: "scoring", language, done: i + 1, total: fresh.length, percent });
  }

  const avgScore = await refreshAvgScore(projectId, language);
  await setDub(projectId, language, { status: "done", progress: 100, error: null });
  const status = await refreshProjectStatus(projectId);
  publish(projectId, { type: "done", stage: "dub", language, status, flagged, avgScore });
  return { language, segments: total, flagged, avgScore };
}

export async function dubHandler(job, ctx) {
  const { projectId, language } = job.payload;
  try {
    return await runDub(projectId, language, ctx);
  } catch (err) {
    const final = err instanceof PermanentJobError || job.attempts >= job.maxAttempts;
    if (final) {
      await setDub(projectId, language, { status: "failed", error: describeError(err) }).catch(() => {});
      await refreshProjectStatus(projectId).catch(() => {});
      publish(projectId, { type: "failed", stage: "dub", language, error: describeError(err) });
    } else {
      publish(projectId, { type: "retrying", stage: "dub", language, error: describeError(err) });
    }
    throw err;
  }
}