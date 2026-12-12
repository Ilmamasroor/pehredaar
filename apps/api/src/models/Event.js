// TODO (Mubashshira): Mongoose schema — _id, sessionId, ts, type, payload, frameUrl
import mongoose from "mongoose";

const eventSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, index: true },
  type: { type: String, required: true },
  stage: { type: String },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  at: { type: Date, default: Date.now },
});

export const Event = mongoose.models.Event || mongoose.model("Event", eventSchema);
export default Event;