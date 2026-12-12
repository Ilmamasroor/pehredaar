// TODO (Mubashshira): Mongoose schema — _id, sessionId, alertId, predictedStage, verdict, frameUrl, ts
import mongoose from "mongoose";

const correctionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, index: true },
  predictedStage: { type: String },
  correctedStage: { type: String, required: true },
  at: { type: Date, default: Date.now },
});

export const Correction =
  mongoose.models.Correction || mongoose.model("Correction", correctionSchema);
export default Correction;