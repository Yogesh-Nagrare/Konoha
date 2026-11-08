import mongoose from "mongoose";

const versionSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Segment", required: true, index: true },
    language: { type: String, required: true },
    text: { type: String, required: true },
    source: { type: String, enum: ["adapt", "shorten", "user"], required: true },
  },
  { timestamps: true }
);

export default mongoose.model("Version", versionSchema);