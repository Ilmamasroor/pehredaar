
import mongoose from "mongoose";

const sessionSchema = new mongoose.Schema(
  {
    // MongoDB automatically generates _id.
    // Its string representation is the sessionId.

    // Same identifier as the Stove MongoDB _id.
    stoveId: {
      type: String,
      required: true,
      index: true,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    mode: {
      type: String,
      required: true,
    },

    state: {
      type: String,
      default: "WATCHING",
    },

    targetWhistles: {
      type: Number,
      min: 0,
    },

    whistleCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    timerMin: {
      type: Number,
      min: 0,
    },

    startedAt: {
      type: Date,
      default: Date.now,
    },

    endedAt: {
      type: Date,
    },

    endReason: {
      type: String,
    },

    // Runtime fields used by the Core API and rules integration.
    lastStage: {
      type: String,
    },

    recentStages: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },

    snoozedUntil: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    pendingCommand: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    alertFrameUrl: {
      type: String,
    },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

sessionSchema.index({ stoveId: 1, startedAt: -1 });

export const Session =
  mongoose.models.Session ||
  mongoose.model("Session", sessionSchema);

export default Session;
