import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import ffprobe from "ffprobe-static";

function run(name, bin, args) {
  return new Promise((resolve, reject) => {
    if (!bin) return reject(new Error(`${name} binary not available on this platform`));
    const p = spawn(bin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", (err) => reject(new Error(`Could not start ${name}: ${err.message}`)));
    p.on("close", (code) => {
      if (code === 0) return resolve({ stdout, stderr });
      const tail = stderr.trim().split("\n").slice(-5).join("\n");
      reject(new Error(`${name} exited with code ${code}:\n${tail}`));
    });
  });
}

export const runFfmpeg = (args) =>
  run("ffmpeg", ffmpegPath, ["-hide_banner", "-nostdin", "-y", ...args]);

export async function probeDuration(file) {
  const { stdout } = await run("ffprobe", ffprobe.path, [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file,
  ]);
  const d = parseFloat(stdout.trim());
  if (!Number.isFinite(d)) throw new Error(`Could not read duration of ${file}`);
  return d;
}