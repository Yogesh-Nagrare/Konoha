import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { patchTranslation, renderTranslation } from "../controllers/segment.controller.js";
import { createLimiter } from "../middleware/rateLimit.js";


const router = Router({ mergeParams: true });
const editLimit = createLimiter({ windowMs: 10 * 60_000, max: 60 });

router.patch("/:segmentId/:language", asyncHandler(patchTranslation));
router.post("/:segmentId/:language/render", asyncHandler(renderTranslation));

router.patch("/:segmentId/:language", editLimit, asyncHandler(patchTranslation));
router.post("/:segmentId/:language/render", editLimit, asyncHandler(renderTranslation));
export default router;