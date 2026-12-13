
import mongoose from "mongoose";

// Contract: MongoDB _id is the stoveId (example: "stove-01").

const stoveSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    name: {
      type: String,
      default: "Kitchen stove",
    },
    offAngle: {
      type: Number,
      default: 0,
    },
    lowAngle: {
      type: Number,
      default: 45,
    },
    rimMm: {
      type: Number,
    },
    maxTempC: {
      type: Number,
      default: 250,
    },
    online: {
      type: Boolean,
      default: false,
    },
    lastSeenAt: {
      type: Date,
    },
    config: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

export const Stove =
  mongoose.models.Stove ||
  mongoose.model("Stove", stoveSchema);

export default Stove;
