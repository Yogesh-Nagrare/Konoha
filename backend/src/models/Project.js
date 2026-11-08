import mongoose from "mongoose";

const dubSchema = new mongoose.Schema(
  {
    language: { type: String, required: true },
    // in dubSchema: add "skipped" to the status enum
    status: { type: String, enum: ["pending", "queued", "running", "done", "failed", "skipped"], default: "pending" },
    progress: { type: Number, default: 0 }, // 0-100
    error: String,
    audioPath: String,
    videoPath: String,
    srtPath: String,
    avgScore: Number,
    voice: String, // voice key like "timbre-v2.5:Zahira"; empty = the language's default
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    originalName: String,
    videoPath: { type: String, required: true },
    audioPath: String,
    durationSec: Number,
    // in projectSchema: replace the sourceLanguage line and add detectedLanguage
    sourceLanguage: { type: String, default: "auto" }, // "auto" or a language code
    detectedLanguage: String,                          // filled in after ingest when source was "auto"
    targetLanguages: [String],
    status: {
      type: String,
      enum: ["uploaded", "ingesting", "ready", "dubbing", "done", "failed", "expired"],
      default: "uploaded",
    },
    error: String,
    dubs: [dubSchema],
  },
  { timestamps: true }
);

export default mongoose.model("Project", projectSchema);