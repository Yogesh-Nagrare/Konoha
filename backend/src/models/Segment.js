import mongoose from "mongoose";

const translationSchema = new mongoose.Schema(
  {
    language: { type: String, required: true },
    text: { type: String, default: "" },
    audioPath: String,
    audioDurationSec: Number,
    speed: { type: Number, default: 1 },
    fitTries: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending", "adapting", "speaking", "fitting", "done", "failed"],
      default: "pending",
    },
    error: String,
    edited: { type: Boolean, default: false }, // true once a human changed the text
    flagged: { type: Boolean, default: false },
    flagReason: String,
    score: Number,
    isMock: { type: Boolean, default: false },
    needsRender: { type: Boolean, default: false }, // text edited, audio not re-rendered yet
    voice: String,                                  // voice key this line was rendered with
    textIsMock: { type: Boolean, default: false },  // true when a mock translator wrote the text
  },
  { _id: false }
);

const segmentSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    idx: { type: Number, required: true },
    startSec: { type: Number, required: true },
    endSec: { type: Number, required: true },
    srcText: { type: String, default: "" },
    srcIsMock: { type: Boolean, default: false }, // mock transcripts are always identifiable
    clipPath: String,
    translations: [translationSchema],
    srcLanguage: String,
    sttDone: { type: Boolean, default: false }, // lets a retry skip segments already transcribed (no repeat API calls)
  },
  { timestamps: true }
);

segmentSchema.index({ projectId: 1, idx: 1 }, { unique: true });
segmentSchema.virtual("slotSec").get(function () {
  return +(this.endSec - this.startSec).toFixed(3);
});

export default mongoose.model("Segment", segmentSchema);