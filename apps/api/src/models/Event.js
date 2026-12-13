
import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    // Reference to the MongoDB Session document.
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Session",
      required: true,
      index: true,
    },

    ts: {
      type: Date,
      default: Date.now,
      index: true,
    },

    type: {
      type: String,
      required: true,
    },

    stage: {
      type: String,
    },

    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    frameUrl: {
      type: String,
    },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

eventSchema.index({ sessionId: 1, ts: -1 });

export const Event =
  mongoose.models.Event ||
  mongoose.model("Event", eventSchema);

export default Event;
