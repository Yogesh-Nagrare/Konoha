import fs from "node:fs/promises";
import path from "node:path";
import Segment from "../models/Segment.js";
import { PermanentJobError } from "../jobs/queue.js";
import { mixClips } from "./mixAudio.js";
import { buildSrt } from "./buildSubtitles.js";
import { TTS_SAMPLE_RATE } from "./wav.js";
import { projectPaths } from "../utils/files.js";

export async function assembleDub({ project, language }) {
  const segs = await Segment.find({ projectId: project._id }).sort({ idx: 1 });
  if (!segs.length) throw new PermanentJobError("This project has no segments.");

  const clips = [];
  const cues = [];
  for (const seg of segs) {
    const t = seg.translations.find((x) => x.language === language);
    if (!t || t.status !== "done" || !t.audioPath) throw new Error(`Segment ${seg.idx + 1} has no audio`);
    clips.push({ startSec: seg.startSec, wav: await fs.readFile(t.audioPath) });
    cues.push({ startSec: seg.startSec, endSec: seg.endSec, text: t.text });
  }

  const totalSec = Math.max(project.durationSec ?? 0, segs[segs.length - 1].endSec);
  let mixed;
  try {
    mixed = mixClips({ clips, totalSec, sampleRate: TTS_SAMPLE_RATE });
  } catch (e) {
    throw new PermanentJobError(`Could not mix the audio: ${e.message}`);
  }

  const { outputs } = projectPaths(project._id);
  await fs.mkdir(outputs, { recursive: true });
  const audioPath = path.join(outputs, `dub_${language}.wav`);
  const srtPath = path.join(outputs, `dub_${language}.srt`);
  await fs.writeFile(audioPath, mixed.wav);
  await fs.writeFile(srtPath, buildSrt(cues), "utf8");

  return { audioPath, srtPath, trimmedIdx: mixed.trimmed.map((i) => segs[i].idx), segments: segs.length };
}