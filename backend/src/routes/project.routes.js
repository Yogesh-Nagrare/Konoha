import { Router } from "express";
import { uploadVideo } from "../middleware/upload.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createProject, listProjects, getProject, streamVideo, projectEvents, startDubbing, downloadExport,downloadVideo
} from "../controllers/project.controller.js";
import { createLimiter } from "../middleware/rateLimit.js";


const router = Router();
const uploadLimit = createLimiter({ windowMs: 10 * 60_000, max: 10 });
const dubLimit = createLimiter({ windowMs: 10 * 60_000, max: 20 });
router.post("/", uploadVideo, asyncHandler(createProject));
router.get("/", asyncHandler(listProjects));
router.get("/:id", asyncHandler(getProject));
router.get("/:id/video", asyncHandler(streamVideo));
router.get("/:id/events", asyncHandler(projectEvents));
router.post("/:id/dub", asyncHandler(startDubbing));
router.get("/:id/exports/:language/srt", asyncHandler((req, res, next) => downloadExport(req, res, next, "srt")));
router.get("/:id/exports/:language/audio", asyncHandler((req, res, next) => downloadExport(req, res, next, "audio")));
router.get("/:id/exports/:language/video", asyncHandler(downloadVideo));
router.post("/", uploadLimit, uploadVideo, asyncHandler(createProject));
router.post("/:id/dub", dubLimit, asyncHandler(startDubbing));
export default router;