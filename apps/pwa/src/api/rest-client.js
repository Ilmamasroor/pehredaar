/**
 * The only way the PWA talks to the Core API. Base URL comes from
 * import.meta.env.VITE_API_URL; errors carry the server's code and message.
 */

import { ERROR_CODE } from "../shared/constants.js";
import { ApiError } from "./api-error.js";
import * as mock from "./mock-api.js";

export { ApiError };

export const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

/**
 * USE_MOCK: every screen runs on fake data while the Core API is unavailable.
 * Flip to false once the backend is live; a request that never reaches the
 * server still falls back to mock data, so no screen goes blank.
 */
export const USE_MOCK = true;

async function request(path, { method = "GET", body, isJson = true } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers:
        isJson && body !== undefined
          ? { "Content-Type": "application/json" }
          : undefined,
      body:
        body === undefined ? undefined : isJson ? JSON.stringify(body) : body,
    });
  } catch {
    throw new ApiError(
      ERROR_CODE.INTERNAL,
      "Could not reach the Pehredaar service. Check your connection.",
      {
        network: true,
      },
    );
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = payload?.error ?? {};
    throw new ApiError(
      error.code ?? ERROR_CODE.INTERNAL,
      error.message ?? `Request failed (${response.status}).`,
    );
  }

  if (response.status === 204) return null;
  return response.json().catch(() => null);
}

/** Real call when the flag is off, mock data otherwise (or on a network failure). */
async function call(realCall, mockCall) {
  if (USE_MOCK) return mockCall();
  try {
    return await realCall();
  } catch (error) {
    if (error instanceof ApiError && error.network) return mockCall();
    throw error;
  }
}

export function getStoveStatus(stoveId) {
  return call(
    () => request(`/api/stoves/${stoveId}/status`),
    () => mock.getStoveStatus(stoveId),
  );
}

export function getStove(stoveId) {
  return call(
    () => request(`/api/stoves/${stoveId}`),
    () => mock.getStove(stoveId),
  );
}

export function getSessions(stoveId) {
  return call(
    () => request(`/api/sessions?stoveId=${encodeURIComponent(stoveId)}`),
    () => mock.getSessions(stoveId),
  );
}

export function getSession(sessionId) {
  return call(
    () => request(`/api/sessions/${sessionId}`),
    () => mock.getSession(sessionId),
  );
}

/** Body is exactly { stoveId, mode, targetWhistles?, timerMin? }. */
export function createSession({ stoveId, mode, targetWhistles, timerMin }) {
  const body = { stoveId, mode };
  if (typeof targetWhistles === "number") body.targetWhistles = targetWhistles;
  if (typeof timerMin === "number") body.timerMin = timerMin;

  return call(
    () => request("/api/sessions", { method: "POST", body }),
    () => mock.createSession(body),
  );
}

/** multipart JPEG, cropped to the framing box and scaled to 640 px wide. */
export function postFrame(sessionId, frameBlob) {
  const form = new FormData();
  form.append("frame", frameBlob, "frame.jpg");

  return call(
    () =>
      request(`/api/sessions/${sessionId}/frames`, {
        method: "POST",
        body: form,
        isJson: false,
      }),
    () => mock.postFrame(sessionId, frameBlob),
  );
}

export function postWhistleEvent(sessionId, count) {
  const body = { type: "WHISTLE", count };
  return call(
    () =>
      request(`/api/sessions/${sessionId}/events`, { method: "POST", body }),
    () => mock.postEvent(sessionId, body),
  );
}

export function postFeedback(sessionId, alertId, verdict) {
  const body = { alertId, verdict };
  return call(
    () =>
      request(`/api/sessions/${sessionId}/feedback`, { method: "POST", body }),
    () => mock.postFeedback(sessionId, body),
  );
}

export function stopSession(sessionId) {
  return call(
    () => request(`/api/sessions/${sessionId}/stop`, { method: "POST" }),
    () => mock.stopSession(sessionId),
  );
}

export function nudgeKnob(stoveId, deltaDeg) {
  const body = { deltaDeg };
  return call(
    () => request(`/api/stoves/${stoveId}/nudge`, { method: "POST", body }),
    () => mock.nudge(deltaDeg),
  );
}

export function saveStoveConfig(stoveId, patch) {
  return call(
    () =>
      request(`/api/stoves/${stoveId}/config`, { method: "POST", body: patch }),
    () => mock.saveConfig(patch),
  );
}

export function subscribePush(subscription) {
  return call(
    () =>
      request("/api/push/subscribe", { method: "POST", body: subscription }),
    () => mock.subscribePush(subscription),
  );
}
