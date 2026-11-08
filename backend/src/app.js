import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import env from "./config/env.js";
import { LANGUAGES } from "./providers/languages.js";
import projectRoutes from "./routes/project.routes.js";
import segmentRoutes from "./routes/segment.routes.js";
import { describeError, isProviderError } from "./utils/describeError.js";
import { parseOrigins } from "./utils/origins.js";
import { voicesCatalog } from "./providers/voices.js";

import fs from "node:fs";
import ffmpegPath from "ffmpeg-static";
import ffprobe from "ffprobe-static";

const app = express();

app.set("trust proxy", 1); // Render sits behind a proxy, so req.ip is the client's
const origins = parseOrigins(env.FRONTEND_URL);
app.use(cors({ origin: origins.length === 1 ? origins[0] : origins }));

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  const states = ["disconnected", "connected", "connecting", "disconnecting"];
  const db = states[mongoose.connection.readyState] ?? "unknown";
  res.status(db === "connected" ? 200 : 503).json({
    ok: db === "connected",
    db,
    providers: {
      stt: env.MOCK_STT ? "mock" : "gnani-prisma",
      tts: env.MOCK_TTS ? "mock" : "gnani-timbre",
      llm: env.LLM_PROVIDER,
    },
    uptimeSec: Math.round(process.uptime()),
    tools: { ffmpeg: Boolean(ffmpegPath) && fs.existsSync(ffmpegPath), ffprobe: Boolean(ffprobe.path) && fs.existsSync(ffprobe.path) },
  });
});

app.get("/api/languages", (req, res) => {
  res.json({ languages: LANGUAGES.map(({ code, name }) => ({ code, name })) });
});
app.get("/api/voices", (req, res) => res.json({ voices: voicesCatalog() }));

app.use("/api/projects", projectRoutes);
app.use("/api/projects/:id/segments", segmentRoutes);

app.use((req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const tooBig = err.code === "LIMIT_FILE_SIZE";
  const provider = isProviderError(err);
  const status = provider ? 502 : err.status || (tooBig ? 413 : 500);
  if (status >= 500) console.error(err);
  const message = tooBig ? `The video is larger than ${env.MAX_UPLOAD_MB} MB.` : describeError(err);
  res.status(status).json({ error: status >= 500 && !provider && env.NODE_ENV === "production" ? "Server error" : message });
});
export default app;