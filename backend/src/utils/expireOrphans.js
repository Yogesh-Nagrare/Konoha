import fs from "node:fs/promises";
import Project from "../models/Project.js";

export const EXPIRED_MESSAGE =
  "This project's files were cleared when the server restarted (free hosting keeps files only temporarily). Upload the video again to redo it.";

// Runs at boot. A project whose uploaded video is gone can no longer be played, dubbed or exported.
export async function expireOrphanedProjects() {
  const live = await Project.find({ status: { $nin: ["expired", "failed"] } }).select("videoPath");
  let expired = 0;
  for (const p of live) {
    const present = await fs.access(p.videoPath).then(() => true, () => false);
    if (present) continue;
    await Project.updateOne({ _id: p._id }, { status: "expired", error: EXPIRED_MESSAGE });
    expired++;
  }
  return expired;
}