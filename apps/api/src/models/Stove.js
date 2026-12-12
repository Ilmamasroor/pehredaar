// TODO (Mubashshira): Mongoose schema — _id (= stoveId), ownerId, name, offAngle, lowAngle, rimMm, maxTempC, online, lastSeenAt
import mongoose from "mongoose";

const stoveSchema = new mongoose.Schema(
  {
    stoveId: { type: String, required: true, unique: true },
    name: { type: String, default: "Kitchen stove" },
    status: { type: String, default: "IDLE" },
    lastSeenAt: { type: Date },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const Stove = mongoose.models.Stove || mongoose.model("Stove", stoveSchema);
export default Stove;