import fs from "node:fs/promises";
import path from "node:path";
import env from "../../config/env.js";
import { gnaniFetch, GnaniError } from "../gnaniClient.js";
import { AUTO } from "../languages.js";

// Clip must be <= 30 s. REST returns text only; our segmenter supplies the timing.
// `language` in the result is what the text is in: detected in auto mode, else the one requested.
export async function transcribe({ filePath, language = env.SOURCE_LANGUAGE }) {
  const auto = language === AUTO;
  const model = auto ? "prisma-v3.0" : env.STT_MODEL; // only v3.0 can detect the language
  const buf = await fs.readFile(filePath);

  const form = new FormData();
  form.append("audio_file", new Blob([buf]), path.basename(filePath));
  form.append("language_code", auto ? "indic-auto" : language);
  if (model !== "prisma-v2.5") form.append("model", model); // v2.5 is the default

  const res = await gnaniFetch("/stt/v3", { method: "POST", body: form });
  const body = await res.json();
  if (body.success === false) throw new GnaniError(`STT failed: ${JSON.stringify(body)}`, res.status);

  return {
    text: body.transcript ?? "",
    model: body.model ?? model,
    language: auto ? (body.detected_language_code ?? null) : language,
    mock: false,
  };
}