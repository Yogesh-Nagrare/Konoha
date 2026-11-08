import env from "../config/env.js";
import Score from "../models/Score.js";
import { transcribe } from "../providers/speechToText/index.js";
import { overrunPct, similarity, combineScores } from "./scoreQuality.js";
import { updateTranslation } from "../utils/segmentStore.js";
import { setDub } from "../utils/projectStore.js";

export const MAX_BACKTRANSCRIBE_SEC = 29; // Gnani STT REST accepts 30 s
export const TRIM_REASON = "Cut short in the mix: the dub runs into the next line";

export function qaSettings() {
  if (!env.QA_BACKTRANSCRIBE) return { backTranscribe: false, skipReason: "Back-transcription is turned off (QA_BACKTRANSCRIBE=false)" };
  if (env.MOCK_TTS) return { backTranscribe: false, skipReason: "TTS is mock: there is no real speech to transcribe" };
  return { backTranscribe: true, skipReason: null };
}

export async function measure({ audioPath, text, language, slotSec, durationSec, threshold, backTranscribe, skipReason = null, transcribeFn = transcribe }) {
  const over = overrunPct(durationSec, slotSec);
  let sim = null;
  let backText = null;
  let isMock = false;
  let note = skipReason;
  let error = null;

  if (backTranscribe) {
    if (durationSec > MAX_BACKTRANSCRIBE_SEC) {
      note = "Too long to back-transcribe (30 s limit)";
    } else {
      try {
        const out = await transcribeFn({ filePath: audioPath, language });
        if (out.mock) {
          isMock = true;
          note = "Mock transcription: similarity not computed";
        } else {
          backText = out.text;
          sim = similarity(text, out.text);
        }
      } catch (err) {
        error = err;
        note = `Back-transcription failed: ${err.message}`;
      }
    }
  }
  const combined = combineScores({ overrunPct: over, similarity: sim, threshold });
  return { overrunPct: over, similarity: sim, backTranscript: backText, isMock, note, error, ...combined };
}

export async function scoreAndSave({ projectId, seg, language, translation, threshold, backTranscribe, skipReason, extraReasons = [], transcribeFn }) {
  const r = await measure({
    audioPath: translation.audioPath,
    text: translation.text,
    language,
    slotSec: seg.endSec - seg.startSec,
    durationSec: translation.audioDurationSec,
    threshold,
    backTranscribe,
    skipReason,
    transcribeFn,
  });
  const reasons = [...r.reasons, ...extraReasons];
  const flagged = reasons.length > 0;
  const reason = reasons.join("; ") || null;

  await Score.updateOne(
    { segmentId: seg._id, language },
    {
      $set: {
        projectId,
        overrunPct: r.overrunPct,
        similarity: r.similarity,
        backTranscript: r.backTranscript,
        finalScore: r.finalScore,
        flagged,
        reason,
        partial: r.partial,
        note: r.note,
        isMock: Boolean(translation.isMock || r.isMock),
      },
    },
    { upsert: true }
  );
  await updateTranslation(seg._id, language, { score: r.finalScore, flagged, flagReason: reason });
  return { ...r, flagged, reason };
}

export async function refreshAvgScore(projectId, language) {
  const scores = await Score.find({ projectId, language, finalScore: { $ne: null } }).select("finalScore");
  const avg = scores.length ? +(scores.reduce((sum, x) => sum + x.finalScore, 0) / scores.length).toFixed(3) : null;
  await setDub(projectId, language, { avgScore: avg });
  return avg;
}