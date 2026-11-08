import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import env from "../config/env.js";
import Project from "../models/Project.js";
import Segment from "../models/Segment.js";
import { enqueue } from "../jobs/queue.js";
import { subscribe, publish } from "../jobs/events.js";
import { validateSource, validateTargets } from "../providers/languages.js";
import { httpError } from "../utils/httpError.js";
import { parseTargets } from "../utils/parse.js";
import { publicProject, publicSegment } from "../utils/views.js";
import Score from "../models/Score.js"
import { ensureDubbedVideo } from "../pipeline/exportVideo.js";
import { pickDubsToStart } from "../utils/projectStore.js";
import { chooseVoiceKey } from "../providers/voices.js";

async function findProject(id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, "Project not found.");
  const project = await Project.findById(id);
  if (!project) throw httpError(404, "Project not found.");
  return project;
}

export async function createProject(req, res) {
  if (!req.file) throw httpError(400, "Attach a video in the 'video' field.");
  let project;
  try {
    const source = validateSource(String(req.body.sourceLanguage || env.SOURCE_LANGUAGE));
    const targets = validateTargets(parseTargets(req.body.targetLanguages), source);
    const title = String(req.body.title || "").trim() || path.parse(req.file.originalname).name;
    project = await Project.create({
      title: title.slice(0, 120),
      originalName: req.file.originalname,
      videoPath: req.file.path,
      sourceLanguage: source,
      targetLanguages: targets,
    });
  } catch (err) {
    await fs.rm(req.file.path, { force: true }); // don't keep a video for a rejected request
    throw err;
  }
  const job = await enqueue("ingest", { projectId: String(project._id) }, { dedupeKey: `ingest:${project._id}` });
  res.status(201).json({ project: publicProject(project), jobId: String(job._id) });
}

export async function listProjects(req, res) {
  const projects = await Project.find().sort({ createdAt: -1 }).limit(50);
  res.json({ projects: projects.map(publicProject) });
}

export async function getProject(req, res) {
  const project = await findProject(req.params.id);
  const segments = await Segment.find({ projectId: project._id }).sort({ idx: 1 });
  const scores = await Score.find({ projectId: project._id });
  const bySegment = {};
  for (const sc of scores) (bySegment[sc.segmentId] ??= []).push(sc);
  res.json({
    project: publicProject(project),
    segments: segments.map((s) => publicSegment(s, bySegment[s._id] ?? [])),
  });
}

export async function streamVideo(req, res, next) {
  const project = await findProject(req.params.id);
  res.sendFile(path.resolve(project.videoPath), (err) => {
    if (err && !res.headersSent) next(httpError(404, "Video file not found on the server."));
  });
}

export async function projectEvents(req, res) {
  const project = await findProject(req.params.id);
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  const view = publicProject(project);
  send({ type: "snapshot", status: view.status, error: view.error, dubs: view.dubs, at: Date.now() });

  const unsubscribe = subscribe(project._id, send);
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 25000); // keeps proxies from closing an idle stream
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}
export async function startDubbing(req, res) {
  const project = await findProject(req.params.id);
  if (project.status === "expired") throw httpError(410, project.error);
  if (!["ready", "dubbing", "done"].includes(project.status)) {
    throw httpError(409, `This project is "${project.status}". Wait until transcription has finished.`);
  }
  const known = project.dubs.map((d) => d.language);
  const requested = req.body?.languages !== undefined ? [...new Set(parseTargets(req.body.languages))] : null;
  if (requested) {
    const unknown = requested.filter((l) => !known.includes(l));
    if (unknown.length) throw httpError(400, `Not a target language of this project: ${unknown.join(", ")}`);
  }
  const chosen = pickDubsToStart(project.dubs, requested);
  if (!chosen.length) throw httpError(400, "Nothing to dub: every language is already running, done or skipped.");

  // Validate every requested voice first, so a bad voice changes nothing.
  const picks = chosen.map((d) => ({ d, voice: chooseVoiceKey(d.language, req.body?.voices?.[d.language], d.voice) }));

  const jobs = [];
  for (const { d, voice } of picks) {
    await Project.updateOne(
      { _id: project._id },
      { $set: { "dubs.$[d].status": "queued", "dubs.$[d].progress": 0, "dubs.$[d].error": null, "dubs.$[d].voice": voice } },
      { arrayFilters: [{ "d.language": d.language }] }
    );
    const job = await enqueue("dub", { projectId: String(project._id), language: d.language }, { dedupeKey: `dub:${project._id}:${d.language}` });
    jobs.push({ language: d.language, jobId: String(job._id) });
  }
  await Project.updateOne({ _id: project._id }, { status: "dubbing" });
  const fresh = await Project.findById(project._id);
  publish(project._id, { type: "status", status: "dubbing", dubs: publicProject(fresh).dubs });
  res.status(202).json({ project: publicProject(fresh), jobs });
}

export async function downloadExport(req, res, next, kind) {
  const project = await findProject(req.params.id);
  const dub = project.dubs.find((d) => d.language === req.params.language);
  const file = kind === "srt" ? dub?.srtPath : dub?.audioPath;
  if (!file) throw httpError(404, "That export is not ready.");
  const base = project.title.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 80) || "dub";
  res.download(path.resolve(file), `${base}.${dub.language}.${kind === "srt" ? "srt" : "wav"}`, (err) => {
    if (err && !res.headersSent) next(httpError(404, "The file is no longer on the server."));
  });
}


export async function downloadVideo(req, res, next) {
  const project = await findProject(req.params.id);
  const dub = project.dubs.find((d) => d.language === req.params.language);
  if (!dub || dub.status !== "done" || !dub.audioPath) throw httpError(404, "That dub is not ready.");
  const file = await ensureDubbedVideo({ project, language: dub.language, audioPath: dub.audioPath, srtPath: dub.srtPath });
  const base = project.title.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 80) || "dub";
  res.download(file, `${base}.${dub.language}.mp4`, (err) => {
    if (err && !res.headersSent) next(httpError(404, "The file is no longer on the server."));
  });
}