// Session: _id, stoveId, mode, state, targetWhistles, whistleCount, timerMin, startedAt, endedAt, endReason
import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    stoveId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    mode: { type: String },
    state: { type: String },
    status: { type: String, default: "ACTIVE" },
    dish: { type: String },
    targetWhistles: { type: Number },
    timerMin: { type: Number },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date },
    endReason: { type: String },
    lastStage: { type: String },
    whistleCount: { type: Number, default: 0 },
    recentStages: { type: [mongoose.Schema.Types.Mixed], default: [] },
    snoozedUntil: { type: mongoose.Schema.Types.Mixed, default: {} },
    pendingCommand: { type: mongoose.Schema.Types.Mixed, default: null },
    alertFrameUrl: { type: String },
  },
  { timestamps: true, minimize: false }
);

export const Session = mongoose.models.Session || mongoose.model("Session", sessionSchema);
export default Session;