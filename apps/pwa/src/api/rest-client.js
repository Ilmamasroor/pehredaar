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
 * USE_MOCK: fake data for screens while the Core API is unavailable. Set
 * VITE_USE_MOCK=true to turn it on; off by default. With it off a failed
 * request shows the server's error message and never serves mock data.
 */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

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

/** Real call when the flag is off, mock data otherwise. Never both. */
async function call(realCall, mockCall) {
  if (USE_MOCK) return mockCall();
  return realCall();
}

/** Milliseconds for an event time: ISO 8601 from the API, epoch ms from a device. */
const timeOf = (at) => {
  const ms = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * One shape for every screen, whatever the API or the mock sent.
 *
 * The API identifies a session by Mongo `_id` (the list has no `sessionId`) and
 * stores an event as `{ _id, ts, type, payload }` with the details inside
 * `payload`, newest first. The screens read `sessionId` and a flat event
 * `{ type, at, alertId, ...payload }` oldest first, and an ALERT's alertId is
 * the id of the event itself. A session keeps every other field, and `events`
 * stays absent when the response had none, so History can tell "the server sent
 * no events" from "nothing happened".
 */
export function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (!value || typeof value !== "object") return value;

  // An event from the API. Mock and socket events are already flat and have no
  // `ts`, so they fall through untouched.
  if (typeof value.type === "string" && value.ts !== undefined) {
    const { _id, ts, type, payload, ...rest } = value;
    const flat = { ...rest, type, at: ts, ...payload };
    const alertId =
      type === "ALERT" && _id != null ? String(_id) : payload?.alertId;
    if (alertId != null) flat.alertId = alertId;
    return flat;
  }

  // A session, or a stove, which passes through with its fields intact.
  const next = { ...value };
  // `_id` is the id the API actually keys sessions by, so it wins over any
  // `sessionId` the detail happens to carry. A stove has `_id` too but no
  // `mode`, so it is left alone.
  if (next._id != null && typeof next.mode === "string") {
    next.sessionId = String(next._id);
  }
  if (Array.isArray(next.events)) {
    next.events = next.events
      .map(normalize)
      .sort((a, b) => timeOf(a?.at) - timeOf(b?.at));
  }
  return next;
}

export function getStoveStatus(stoveId) {
  return call(
    () => request(`/api/stoves/${stoveId}/status`),
    () => mock.getStoveStatus(stoveId),
  ).then(normalize);
}

export function getStove(stoveId) {
  return call(
    () => request(`/api/stoves/${stoveId}`),
    () => mock.getStove(stoveId),
  ).then(normalize);
}

export function getSessions(stoveId) {
  return call(
    () => request(`/api/sessions?stoveId=${encodeURIComponent(stoveId)}`),
    () => mock.getSessions(stoveId),
  ).then(normalize);
}

export function getSession(sessionId) {
  return call(
    () => request(`/api/sessions/${sessionId}`),
    () => mock.getSession(sessionId),
  ).then(normalize);
}

/** Body is exactly { stoveId, mode, targetWhistles?, timerMin? }. */
export function createSession({ stoveId, mode, targetWhistles, timerMin }) {
  const body = { stoveId, mode };
  if (typeof targetWhistles === "number") body.targetWhistles = targetWhistles;
  if (typeof timerMin === "number") body.timerMin = timerMin;

  return call(
    () => request("/api/sessions", { method: "POST", body }),
    () => mock.createSession(body),
  ).then(normalize);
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
  ).then(normalize);
}

export function subscribePush(subscription) {
  return call(
    () =>
      request("/api/push/subscribe", { method: "POST", body: subscription }),
    () => mock.subscribePush(subscription),
  );
}
