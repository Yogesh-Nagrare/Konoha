import fs from "node:fs/promises";
import path from "node:path";
import Version from "../models/Version.js";
import { PermanentJobError } from "../jobs/queue.js";
import { adapt, shorten } from "../providers/translator/index.js";
import { synthesize } from "../providers/textToSpeech/index.js";
import { wavDuration } from "./wav.js";
import { fitTiming } from "./fitTiming.js";
import { updateTranslation } from "../utils/segmentStore.js";

// voice: { name, model, key } from resolveVoice().
// forceText: use exactly this wording (a human's). autoShorten: null = only when the wording is not a human's.
// forceShorten: shorten once before rendering (the editor's "Shorten with AI" button).
export async function dubSegment({
  projectId, seg, language, sourceLang, voice, segDir, maxTries,
  autoShorten = null, forceText = null, forceShorten = false,
}) {
  const slotSec = seg.endSec - seg.startSec;
  const existing = seg.translations.find((t) => t.language === language);
  const humanText = forceText ?? (existing?.edited && existing.text?.trim() ? existing.text : null);
  const wasMockText = existing?.textIsMock ?? existing?.isMock ?? false;
  const keptText =
    !humanText && existing?.status === "done" && existing.text?.trim() && !wasMockText ? existing.text : null;
  let text = humanText ?? keptText;
  const mayShorten = autoShorten ?? !humanText;

  await updateTranslation(seg._id, language, { status: "adapting", error: null });
  let textMock = false;
  let ttsMock = false;
  let adaptedText = null;
  if (!text) {
    const out = await adapt({ text: seg.srcText, sourceLang, targetLang: language, slotSec });
    text = adaptedText = out.text;
    textMock = Boolean(out.mock);
  }

  let forcedShort = false;
  if (forceShorten) {
    // Manual "Shorten with AI": always cut the line, even if the last render already fitted.
    const out = await shorten({ text, targetLang: language, currentSec: existing?.audioDurationSec ?? slotSec, slotSec, keepPct: 75 });
    text = out.text;
    textMock = textMock || Boolean(out.mock);
    forcedShort = true;
  }

  await updateTranslation(seg._id, language, { status: "speaking" });
  const fit = await fitTiming({
    text,
    slotSec,
    maxTries,
    synth: async (t, speed) => {
      const r = await synthesize({ text: t, language, voice: voice.name, model: voice.model, speed });
      ttsMock = ttsMock || Boolean(r.mock);
      try {
        return { audio: r.audio, durationSec: wavDuration(r.audio) };
      } catch (e) {
        throw new PermanentJobError(`Unexpected audio format from the TTS provider: ${e.message}`);
      }
    },
    shorten: mayShorten
      ? async (t, currentSec) => {
          const out = await shorten({ text: t, targetLang: language, currentSec, slotSec });
          textMock = textMock || Boolean(out.mock);
          return out.text;
        }
      : async (t) => t,
  });

  const file = path.join(segDir, `seg_${String(seg.idx + 1).padStart(4, "0")}.wav`);
  await fs.writeFile(file, fit.audio);

  if (adaptedText) await Version.create({ projectId, segmentId: seg._id, language, text: adaptedText, source: "adapt" });
  if (fit.shortened || forcedShort) await Version.create({ projectId, segmentId: seg._id, language, text: fit.text, source: "shorten" });

  await updateTranslation(seg._id, language, {
    text: fit.text,
    audioPath: file,
    audioDurationSec: fit.durationSec,
    speed: fit.speed,
    fitTries: fit.tries,
    status: "done",
    error: null,
    isMock: textMock || ttsMock,
    textIsMock: textMock,
    voice: voice.key,
    needsRender: false,
  });
  return { text: fit.text, fit, isMock: textMock || ttsMock };
}