import env from "./config/env.js";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { ensureStorage } from "./utils/files.js";
import { startJobs } from "./jobs/index.js";
import { expireOrphanedProjects } from "./utils/expireOrphans.js";

async function main() {
  ensureStorage();
  await connectDatabase();
  const expired = await expireOrphanedProjects();
  if (expired) console.log(`[boot] ${expired} project(s) marked expired: their files are gone`);
  const worker = startJobs();

  const server = app.listen(env.PORT, () => {
    console.log(`API listening on :${env.PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close();
    await worker.stop();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Failed to start:", err.message);
  process.exit(1);
});