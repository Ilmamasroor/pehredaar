// TODO (Mubashshira): Mongoose schema — _id, stoveId, mode, state, targetWhistles, whistleCount, timerMin, startedAt, endedAt, endReason
import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    stoveId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    status: { type: String, default: "ACTIVE" },
    dish: { type: String },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date },
    endReason: { type: String },
    lastStage: { type: String },
    whistleCount: { type: Number, default: 0 },
    recentStages: { type: [String], default: [] },
    pendingCommand: { type: mongoose.Schema.Types.Mixed, default: null },
    alertFrameUrl: { type: String },
  },
  { timestamps: true }
);

export const Session = mongoose.models.Session || mongoose.model("Session", sessionSchema);
export default Session;