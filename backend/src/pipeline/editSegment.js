import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import env from "../config/env.js";
import Project from "../models/Project.js";
import Segment from "../models/Segment.js";
import Version from "../models/Version.js";
import { httpError } from "../utils/httpError.js";
import { withLock } from "../utils/mutex.js";
import { updateTranslation } from "../utils/segmentStore.js";
import { projectPaths } from "../utils/files.js";
import { publish } from "../jobs/events.js";
import { resolveVoice } from "../providers/voices.js";
import { scriptOk } from "../providers/translator/scriptCheck.js";
import { dubSegment } from "./dubSegment.js";
import { assembleDub } from "./assembleDub.js";
import { scoreAndSave, refreshAvgScore, qaSettings, TRIM_REASON } from "./qaRun.js";

export const MAX_TEXT_CHARS = 1000;
const BUSY = new Set(["queued", "running"]);
const keyOf = (projectId, language) => `${projectId}:${language}`;

async function load(projectId, segmentId, language) {
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(segmentId)) throw httpError(404, "Segment not found.");
  const project = await Project.findById(projectId);
  if (!project) throw httpError(404, "Project not found.");
  const dub = project.dubs.find((d) => d.language === language);
  if (!dub) throw httpError(400, `${language} is not a target language of this project.`);
  const seg = await Segment.findOne({ _id: segmentId, projectId });
  if (!seg) throw httpError(404, "Segment not found.");
  const t = seg.translations.find((x) => x.language === language);
  if (!t || !t.text?.trim()) throw httpError(409, "This segment has not been dubbed in that language yet.");
  return { project, dub, seg, t };
}

export async function editTranslationText({ projectId, segmentId, language, text }) {
  const clean = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (!clean) throw httpError(400, "The text cannot be empty.");
  if (clean.length > MAX_TEXT_CHARS) throw httpError(400, `The text is longer than ${MAX_TEXT_CHARS} characters.`);

  return withLock(keyOf(projectId, language), async () => {
    const { dub, seg, t } = await load(projectId, segmentId, language);
    if (BUSY.has(dub.status)) throw httpError(409, "This language is being dubbed right now. Try again when it finishes.");
    const changed = clean !== t.text;
    if (changed) {
      await Version.create({ projectId, segmentId: seg._id, language, text: clean, source: "user" });
      await updateTranslation(seg._id, language, { text: clean, edited: true, needsRender: true });
    }
    return { changed, scriptWarning: !scriptOk(clean, language) }; // a warning, never a block: names and English words are legitimate
  });
}

export async function rerenderSegment({ projectId, segmentId, language, autoShorten = false, forceShorten = false }) {
  return withLock(keyOf(projectId, language), async () => {
    const { project, dub, seg, t } = await load(projectId, segmentId, language);
    if (dub.status !== "done") throw httpError(409, "Dub this language first: re-rendering needs a finished dub.");

    const paths = projectPaths(project._id);
    const segDir = path.join(paths.tts, language);
    await fs.mkdir(segDir, { recursive: true });
    publish(projectId, { type: "rendering", segmentId: String(seg._id), language });

    await dubSegment({
      projectId: project._id,
      seg,
      language,
      sourceLang: project.detectedLanguage || project.sourceLanguage,
      voice: resolveVoice(language, dub.voice),
      segDir,
      maxTries: env.MAX_FIT_TRIES,
      autoShorten,
      forceShorten,      
      forceText: t.text, // the wording on screen is the wording that gets spoken
    });
    const assembled = await assembleDub({ project, language });

    const fresh = await Segment.findById(seg._id);
    const translation = fresh.translations.find((x) => x.language === language);
    const qa = qaSettings();
    const result = await scoreAndSave({
      projectId: project._id,
      seg: fresh,
      language,
      translation,
      threshold: env.QA_FLAG_THRESHOLD,
      backTranscribe: qa.backTranscribe,
      skipReason: qa.skipReason,
      extraReasons: assembled.trimmedIdx.includes(fresh.idx) ? [TRIM_REASON] : [],
    });
    const avgScore = await refreshAvgScore(project._id, language);
    publish(projectId, { type: "rendered", segmentId: String(seg._id), language, flagged: result.flagged, score: result.finalScore, avgScore });
    return { flagged: result.flagged, reason: result.reason, score: result.finalScore, partial: result.partial, avgScore };
  });
}