import mongoose from "mongoose";

const scoreSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Segment", required: true },
    language: { type: String, required: true },
    overrunPct: Number,
    similarity: Number, // null when no real back-transcription happened
    backTranscript: String,
    finalScore: Number,
    flagged: { type: Boolean, default: false },
    reason: String,
    isMock: { type: Boolean, default: false },
    partial: { type: Boolean, default: false }, // true = no similarity, timing only
    note: String,                               // why it is partial, if it is
  },
  { timestamps: true }
);

scoreSchema.index({ segmentId: 1, language: 1 }, { unique: true }); // latest score only; history lives in Version

export default mongoose.model("Score", scoreSchema);