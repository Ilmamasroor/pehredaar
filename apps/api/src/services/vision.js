import { env } from "../config/env.js";
import { ApiError } from "../middleware/errorHandler.js";

export async function classify(mode, imageBuffer, history) {
  // Mock until Fatima's token is set. Remove this line when VISION_TOKEN is filled in.
  if (!env.VISION_TOKEN) return { stage: "CALM", confidence: 0.9, notes: "mock" };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(`${env.VISION_URL}/v1/classify`, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.VISION_TOKEN}` },
      body: JSON.stringify({ mode, imageBase64: imageBuffer.toString("base64"), history }),
    });
    if (!r.ok) {
      console.warn(JSON.stringify({ level: "warn", msg: "vision error", status: r.status }));
      throw new Error("vision " + r.status);
    }
    const d = await r.json();
    return typeof d.stage === "string" ? d : { stage: "UNKNOWN", confidence: 0, notes: "" };
  } catch {
    throw new ApiError("VISION_TIMEOUT", "Vision service did not respond");
  } finally {
    clearTimeout(t);
  }
}