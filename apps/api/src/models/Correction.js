
import mongoose from "mongoose";

const correctionSchema = new mongoose.Schema(
  {
    // MongoDB Session document reference.
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Session",
      required: true,
      index: true,
    },

    // MongoDB ALERT Event document reference.
    alertId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },

    predictedStage: {
      type: String,
    },

    verdict: {
      type: String,
      enum: ["CONFIRM", "NOT_YET", "WRONG"],
      required: true,
    },

    frameUrl: {
      type: String,
    },

    ts: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

correctionSchema.index({ sessionId: 1, ts: -1 });

export const Correction =
  mongoose.models.Correction ||
  mongoose.model("Correction", correctionSchema);

export default Correction;
