import Project from "../models/Project.js";

export function projectStatusFromDubs(dubs) {
  if (dubs.some((d) => d.status === "queued" || d.status === "running")) return "dubbing";
  if (dubs.some((d) => d.status === "done")) return "done";
  return "ready";
}

export async function setDub(projectId, language, fields) {
  const $set = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`dubs.$[d].${k}`, v]));
  await Project.updateOne({ _id: projectId }, { $set }, { arrayFilters: [{ "d.language": language }] });
}

export async function refreshProjectStatus(projectId) {
  const p = await Project.findById(projectId).select("dubs");
  if (!p) return null;
  const status = projectStatusFromDubs(p.dubs);
  await Project.updateOne({ _id: projectId }, { status });
  return status;
}

// Which dubs a "start dubbing" request should enqueue.
export function pickDubsToStart(dubs, requested) {
  return dubs.filter(
    (d) =>
      d.status !== "skipped" &&
      d.status !== "running" &&
      (requested ? requested.includes(d.language) : d.status === "pending" || d.status === "failed")
  );
}
