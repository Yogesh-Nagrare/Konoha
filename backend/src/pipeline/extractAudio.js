import fs from "node:fs/promises";
import path from "node:path";
import { runFfmpeg, probeDuration } from "./ffmpeg.js";

// Mono 16 kHz WAV, the format speech models want.
export async function extractAudio(videoPath, outWav) {
  await fs.mkdir(path.dirname(outWav), { recursive: true });
  try {
    await runFfmpeg(["-i", videoPath, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", outWav]);
  } catch (err) {
    if (/does not contain any stream/i.test(err.message)) {
      throw new Error("This video has no audio track.");
    }
    throw err;
  }
  return { wavPath: outWav, durationSec: await probeDuration(outWav) };
}