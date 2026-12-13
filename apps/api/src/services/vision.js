
import { env } from "../config/env.js";
import { ApiError } from "../middleware/errorHandler.js";

const TIMEOUT_MS = 8000;

export async function classify(mode, imageBuffer, history) {
  if (!env.VISION_TOKEN) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "VISION_TOKEN is missing. Returning UNKNOWN.",
      })
    );

    return {
      stage: "UNKNOWN",
      confidence: 0,
      notes: "Vision service authentication is not configured.",
    };
  }

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    const r = await fetch(`${env.VISION_URL}/v1/classify`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.VISION_TOKEN}`,
      },
      body: JSON.stringify({
        mode,
        imageBase64: imageBuffer.toString("base64"),
        history,
      }),
    });

    if (!r.ok) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "Vision service returned an error",
          status: r.status,
        })
      );

      throw new Error(`Vision service returned ${r.status}`);
    }

    const d = await r.json();

    if (typeof d.stage !== "string") {
      return { stage: "UNKNOWN", confidence: 0, notes: "" };
    }

    return {
      stage: d.stage,
      confidence: Number.isFinite(d.confidence) ? d.confidence : 0,
      notes: d.notes ?? "",
    };
  } catch (e) {
    if (e.name === "AbortError") {
      console.error("Vision service timeout");

      throw new ApiError(
        "VISION_TIMEOUT",
        "Vision service did not respond"
      );
    }

    if (e instanceof ApiError) throw e;

    console.error(
      JSON.stringify({
        level: "error",
        msg: "Vision service request failed",
        error: e.message,
        cause: e.cause?.message,
        code: e.cause?.code,
        hostname: e.cause?.hostname,
        errno: e.cause?.errno,
        syscall: e.cause?.syscall,
        address: e.cause?.address,
        port: e.cause?.port,
      })
    );

    throw new ApiError(
      "VISION_ERROR",
      "Vision service request failed"
    );
  } finally {
    clearTimeout(t);
  }
}
