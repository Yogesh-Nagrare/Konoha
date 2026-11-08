import fs from "node:fs";
import path from "node:path";
import env from "../config/env.js";

export const storageRoot = path.resolve(env.STORAGE_DIR);
export const dirs = {
  videos: path.join(storageRoot, "videos"),
  temp: path.join(storageRoot, "temp"),
  outputs: path.join(storageRoot, "outputs"),
};

// Render's disk starts empty after every deploy, so create folders on boot.
export function ensureStorage() {
  Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));
}


export function projectPaths(projectId) {
  const temp = path.join(dirs.temp, String(projectId));
  return {
    temp,
    segments: path.join(temp, "segments"),
    tts: path.join(temp, "tts"),
    outputs: path.join(dirs.outputs, String(projectId)),
  };
}