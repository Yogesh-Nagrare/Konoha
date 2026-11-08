import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import env from "../config/env.js";
import { dirs } from "../utils/files.js";
import { httpError } from "../utils/httpError.js";

const ALLOWED = new Set([".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v"]);

export const uploadVideo = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, dirs.videos),
    filename: (req, file, cb) => cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ok = ALLOWED.has(path.extname(file.originalname).toLowerCase());
    cb(ok ? null : httpError(400, "Only mp4, mov, mkv, webm, avi or m4v videos are allowed."), ok);
  },
}).single("video");