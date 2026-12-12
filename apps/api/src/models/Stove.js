// Stove: _id (= stoveId), ownerId, name, offAngle, lowAngle, rimMm, maxTempC, online, lastSeenAt
import mongoose from "mongoose";

const stoveSchema = new mongoose.Schema(
  {
    stoveId: { type: String, required: true, unique: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    name: { type: String, default: "Kitchen stove" },
    offAngle: { type: Number, default: 0 },
    lowAngle: { type: Number, default: 45 },
    rimMm: { type: Number },
    maxTempC: { type: Number, default: 250 },
    online: { type: Boolean, default: false },
    status: { type: String, default: "IDLE" },
    lastSeenAt: { type: Date },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const Stove = mongoose.models.Stove || mongoose.model("Stove", stoveSchema);
export default Stove;