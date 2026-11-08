import Segment from "../models/Segment.js";
import Score from "../models/Score.js";
import { publicSegment } from "../utils/views.js";
import { editTranslationText, rerenderSegment } from "../pipeline/editSegment.js";

async function segmentView(segmentId) {
  const [seg, scores] = await Promise.all([Segment.findById(segmentId), Score.find({ segmentId })]);
  return publicSegment(seg, scores);
}

export async function patchTranslation(req, res) {
  const { id, segmentId, language } = req.params;
  const out = await editTranslationText({ projectId: id, segmentId, language, text: req.body?.text });
  res.json({ ...out, segment: await segmentView(segmentId) });
}

export async function renderTranslation(req, res) {
  const { id, segmentId, language } = req.params;
  const out = await rerenderSegment({ projectId: id, segmentId, language, autoShorten: req.body?.autoShorten === true, forceShorten: req.body?.forceShorten === true,});
  res.json({ ...out, segment: await segmentView(segmentId) });
}