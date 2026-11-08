import fs from "node:fs/promises";
import path from "node:path";
import { runFfmpeg } from "./ffmpeg.js";
import { withLock } from "../utils/mutex.js";
import { httpError } from "../utils/httpError.js";
import { projectPaths } from "../utils/files.js";

// MP4 language tags are ISO 639-2 (three letters).
const ISO3 = { hi: "hin", mr: "mar", ta: "tam", te: "tel", kn: "kan", ml: "mal", bn: "ben", gu: "guj", pa: "pan", en: "eng" };
export const iso3 = (language) => ISO3[String(language ?? "").split("-")[0]] ?? null;

// Original video + the dub as its only audio, plus the subtitles as a selectable text track when an srt is given.
// The original soundtrack is replaced, not mixed.
export function muxArgs({ videoPath, audioPath, outPath, srtPath = null, language = null, reencode = false }) {
  const tag = iso3(language);
  return [
    "-i", videoPath, "-i", audioPath, ...(srtPath ? ["-i", srtPath] : []),
    "-map", "0:v:0", "-map", "1:a:0", ...(srtPath ? ["-map", "2:s:0"] : []),
    ...(reencode ? ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p"] : ["-c:v", "copy"]),
    "-c:a", "aac", "-b:a", "128k",
    ...(srtPath ? ["-c:s", "mov_text", ...(tag ? ["-metadata:s:s:0", `language=${tag}`] : [])] : []),
    "-movflags", "+faststart", "-f", "mp4", outPath,
  ];
}

// Copy the video stream (fast, lossless). If the container can't take it, re-encode instead (slow).
export async function muxDub(args) {
  try {
    await runFfmpeg(muxArgs(args));
    return { reencoded: false };
  } catch (err) {
    if (/matches no streams/i.test(err.message)) throw httpError(422, "This file has no video track.");
    await runFfmpeg(muxArgs({ ...args, reencode: true }));
    return { reencoded: true };
  }
}

const statOrNull = (p) => fs.stat(p).catch(() => null);

// Builds dub_<lang>.subs.mp4 on first request and caches it. It is rebuilt when the dub audio or the subtitles are newer,
// i.e. after a re-render. Written to a .part file first, so a failed build is never served.
// Shares its lock with edits and re-renders, so the audio can't change while ffmpeg reads it.
export function ensureDubbedVideo({ project, language, audioPath, srtPath = null }) {
  const { outputs } = projectPaths(project._id);
  const out = path.join(outputs, `dub_${language}.subs.mp4`); // new name, so older subtitle-less caches are not reused

  return withLock(`${project._id}:${language}`, async () => {
    const [aud, vid, srt] = await Promise.all([
      statOrNull(audioPath),
      statOrNull(project.videoPath),
      srtPath ? statOrNull(srtPath) : null,
    ]);
    if (!aud) throw httpError(404, "The dubbed audio is no longer on the server.");
    if (!vid) throw httpError(404, "The original video is no longer on the server (its disk was reset). Please upload it again to export video.");

    const useSrt = Boolean(srt && srt.size > 0);
    const newest = Math.max(aud.mtimeMs, useSrt ? srt.mtimeMs : 0);
    const cached = await statOrNull(out);
    if (cached && cached.mtimeMs >= newest) return out;

    await fs.mkdir(outputs, { recursive: true });
    const part = out + ".part";
    try {
      await muxDub({ videoPath: project.videoPath, audioPath, outPath: part, srtPath: useSrt ? srtPath : null, language });
      await fs.rm(out, { force: true });
      await fs.rename(part, out);
    } catch (err) {
      await fs.rm(part, { force: true });
      throw err;
    }
    return out;
  });
}