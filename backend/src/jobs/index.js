import env from "../config/env.js";
import { registerHandler, startWorker } from "./queue.js";
import { ingestHandler } from "./ingest.job.js";
import { dubHandler } from "./dub.job.js";

export function startJobs() {
  registerHandler("ingest", ingestHandler);
  registerHandler("dub", dubHandler);
  return startWorker({ concurrency: env.WORKER_CONCURRENCY });
}