import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ["waiting", "active", "completed", "failed"], default: "waiting" },
    dedupeKey: String, // only set while the job is pending, so a project+language can't be queued twice
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    runAt: { type: Date, default: () => new Date() },
    lockedAt: Date,
    lockedBy: String,
    lockToken: String, // changes on every claim, so a stale worker can't overwrite a reclaimed job
    progress: { type: Number, default: 0 },
    result: mongoose.Schema.Types.Mixed,
    error: String,
    finishedAt: Date,
  },
  { timestamps: true }
);

jobSchema.index({ status: 1, runAt: 1, createdAt: 1 });
jobSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
jobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 }); // Atlas free tier is small: purge old jobs

export default mongoose.model("Job", jobSchema);