/**
 * In-memory stand-in for the Core API, used while the backend is not ready.
 * It follows the same contract, including the { error: { code, message } }
 * shape, and plays a short scripted session so every screen has live data.
 */

import {
  ERROR_CODE,
  MODE,
  SESSION_STATE,
  END_REASON,
  STAGE,
  VERDICT,
} from "../shared/constants.js";
import { alertText } from "../shared/alert-messages.js";
import { ApiError } from "./api-error.js";
import { MOCK_FRAMES, MOCK_STOVE, createMockSessions } from "./mock-data.js";

const LATENCY_MS = 280;

const store = {
  stove: { ...MOCK_STOVE },
  online: true,
  knobAngle: 38,
  lastTelemetry: { distanceMm: 118, tempC: 96 },
  sessions: createMockSessions(),
  live: new Map(),
  nextSessionNumber: 1043,
  nextAlertNumber: 1,
};

const wait = (ms = LATENCY_MS) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function findSession(sessionId) {
  const session = store.sessions.find((item) => item.sessionId === sessionId);
  if (!session) {
    throw new ApiError(
      ERROR_CODE.NOT_FOUND,
      "That session is no longer available.",
    );
  }
  return session;
}

/** Stage progression the mock vision service would return for each frame. */
const STAGE_SCRIPT = {
  [MODE.MILK]: [
    { at: 0, stage: STAGE.MILK.CALM },
    { at: 9000, stage: STAGE.MILK.STEAMING },
    { at: 17_000, stage: STAGE.MILK.RISING },
    { at: 25_000, stage: STAGE.MILK.NEAR_RIM },
  ],
  [MODE.ONION]: [
    { at: 0, stage: STAGE.ONION.RAW },
    { at: 8000, stage: STAGE.ONION.TRANSLUCENT },
    { at: 20_000, stage: STAGE.ONION.GOLDEN },
    { at: 30_000, stage: STAGE.ONION.BROWN },
  ],
  [MODE.MASALA]: [
    { at: 0, stage: STAGE.MASALA.RAW },
    { at: 9000, stage: STAGE.MASALA.COOKING },
    { at: 20_000, stage: STAGE.MASALA.OIL_SEPARATING },
  ],
};

/** One scripted alert per mode; the server decides these, the PWA only shows them. */
const ALERT_SCRIPT = {
  [MODE.MILK]: {
    at: 26_000,
    level: "RED",
    stage: STAGE.MILK.NEAR_RIM,
    key: "MILK_NEAR_RIM",
    frame: MOCK_FRAMES.MILK,
  },
  [MODE.ONION]: {
    at: 21_000,
    level: "AMBER",
    stage: STAGE.ONION.GOLDEN,
    key: "ONION_GOLDEN",
    frame: MOCK_FRAMES.ONION,
  },
  [MODE.MASALA]: {
    at: 20_000,
    level: "AMBER",
    stage: STAGE.MASALA.OIL_SEPARATING,
    key: "MASALA_OIL_SEPARATING",
    frame: MOCK_FRAMES.MASALA,
  },
  // The pressure cooker has no clock: it fires when the whistle count reaches
  // targetWhistles (see postEvent).
  [MODE.PRESSURE_COOKER]: {
    level: "RED",
    stage: STAGE.ANY.UNKNOWN,
    key: "WHISTLE_TARGET",
    frame: MOCK_FRAMES.STOVE,
  },
};

function stageFor(mode, elapsedMs) {
  const script = STAGE_SCRIPT[mode];
  if (!script) return STAGE.ANY.UNKNOWN;
  return script.reduce(
    (current, step) => (elapsedMs >= step.at ? step.stage : current),
    script[0].stage,
  );
}

function broadcast(runtime, event, payload) {
  runtime.subscribers.forEach((subscriber) => {
    const handler = subscriber[event];
    if (typeof handler === "function") handler(payload);
  });
}

function clearTimers(runtime) {
  runtime.timers.forEach((timer) => {
    clearTimeout(timer);
    clearInterval(timer);
  });
  runtime.timers = [];
}

function finish(runtime, state, reason) {
  const { session } = runtime;
  session.state = state;
  session.endReason = reason;
  session.endedAt = new Date().toISOString();
  clearTimers(runtime);
  broadcast(runtime, "onState", { state, reason });
}

function raiseAlert(runtime, script) {
  const { session } = runtime;
  if (runtime.alerted) return;
  if (
    session.state === SESSION_STATE.DONE ||
    session.state === SESSION_STATE.STOPPED
  )
    return;

  runtime.alerted = true;
  const message =
    script.key === "WHISTLE_TARGET"
      ? alertText("WHISTLE_TARGET", {
          targetWhistles: session.targetWhistles ?? 1,
        })
      : alertText(script.key);

  const alert = {
    alertId: `alert-${session.sessionId}-${store.nextAlertNumber++}`,
    level: script.level,
    stage: script.stage,
    confidence: 0.9,
    message,
    frameUrl: script.frame,
  };

  session.state = SESSION_STATE.ALERTED;
  session.events.push({
    type: "ALERT",
    ...alert,
    at: new Date().toISOString(),
  });
  broadcast(runtime, "onAlert", alert);
  broadcast(runtime, "onState", { state: SESSION_STATE.ALERTED, reason: null });

  if (script.level === "RED") {
    runtime.timers.push(
      setTimeout(() => {
        store.knobAngle = 0;
        broadcast(runtime, "onKnob", { angle: 0, ok: true });
        finish(runtime, SESSION_STATE.DONE, END_REASON.AUTO_OFF);
      }, 2500),
    );
  }
}

function tick(runtime) {
  const { session } = runtime;
  if (
    session.state !== SESSION_STATE.WATCHING &&
    session.state !== SESSION_STATE.ALERTED
  )
    return;

  const elapsed = Date.now() - runtime.startedAt;
  const target = session.mode === MODE.SIMMER ? 28 : 52;
  store.knobAngle = Math.min(store.knobAngle + 1, target);
  store.lastTelemetry = {
    distanceMm: Math.round(118 + Math.sin(elapsed / 7000) * 4),
    tempC: Math.round(94 + Math.sin(elapsed / 9000) * 6 + elapsed / 60_000),
  };

  broadcast(runtime, "onKnob", { angle: store.knobAngle, ok: true });
  broadcast(runtime, "onTelemetry", store.lastTelemetry);
}

/** SIMMER has no alert: the timer running out is what turns the gas off. */
function startSimmerTimer(runtime) {
  const { session } = runtime;
  if (typeof session.timerMin !== "number") return;

  runtime.timers.push(
    setTimeout(() => {
      store.knobAngle = 0;
      broadcast(runtime, "onKnob", { angle: 0, ok: true });
      finish(runtime, SESSION_STATE.DONE, END_REASON.AUTO_OFF);
    }, session.timerMin * 60_000),
  );
}

function createRuntime(session) {
  store.knobAngle = 0;
  const runtime = {
    session,
    startedAt: Date.now(),
    alerted: false,
    subscribers: new Set(),
    timers: [],
  };
  runtime.timers.push(setInterval(() => tick(runtime), 2000));
  const script = ALERT_SCRIPT[session.mode];
  // Pressure cooker alerts come from the whistle count, not from a timer.
  if (script && typeof script.at === "number")
    runtime.timers.push(
      setTimeout(() => raiseAlert(runtime, script), script.at),
    );
  if (session.mode === MODE.SIMMER) startSimmerTimer(runtime);
  return runtime;
}

export async function getStoveStatus() {
  await wait(120);
  return {
    online: store.online,
    knobAngle: store.knobAngle,
    lastTelemetry: store.lastTelemetry,
  };
}

export async function getStove() {
  await wait(120);
  return { ...store.stove };
}

export async function getSessions(stoveId) {
  await wait();
  return store.sessions
    .filter((session) => !stoveId || session.stoveId === stoveId)
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
    .map((session) => ({ ...session, events: session.events.slice(-20) }));
}

export async function getSession(sessionId) {
  await wait(160);
  const session = findSession(sessionId);
  return { ...session, events: session.events.slice(-20) };
}

export async function createSession({
  stoveId,
  mode,
  targetWhistles,
  timerMin,
}) {
  await wait(420);
  const session = {
    sessionId: `sess-${store.nextSessionNumber++}`,
    stoveId,
    mode,
    state: SESSION_STATE.WATCHING,
    endReason: null,
    startedAt: new Date().toISOString(),
    endedAt: null,
    events: [],
    ...(typeof targetWhistles === "number" ? { targetWhistles } : {}),
    ...(typeof timerMin === "number" ? { timerMin } : {}),
  };
  store.sessions.unshift(session);
  store.live.set(session.sessionId, createRuntime(session));
  return { sessionId: session.sessionId, state: session.state };
}

export async function postFrame(sessionId) {
  await wait(180);
  const session = findSession(sessionId);
  const runtime = store.live.get(sessionId);
  const elapsed = runtime ? Date.now() - runtime.startedAt : 0;
  return {
    stage: stageFor(session.mode, elapsed),
    confidence: Math.min(0.99, 0.62 + Math.random() * 0.34),
    state: session.state,
  };
}

export async function postEvent(sessionId, body) {
  await wait(120);
  const session = findSession(sessionId);
  session.events.push({ ...body, at: new Date().toISOString() });
  const runtime = store.live.get(sessionId);

  // Pressure cooker: the whistle count is the trigger, exactly as the contract says.
  if (
    runtime &&
    body.type === "WHISTLE" &&
    session.mode === MODE.PRESSURE_COOKER &&
    body.count === (session.targetWhistles ?? 1)
  ) {
    raiseAlert(runtime, ALERT_SCRIPT[MODE.PRESSURE_COOKER]);
  }

  return { state: session.state };
}

export async function postFeedback(sessionId, { alertId, verdict }) {
  await wait(220);
  const session = findSession(sessionId);
  session.events.push({
    type: "FEEDBACK",
    alertId,
    verdict,
    at: new Date().toISOString(),
  });
  const runtime = store.live.get(sessionId);

  if (verdict === VERDICT.CONFIRM) {
    if (runtime) {
      finish(runtime, SESSION_STATE.DONE, END_REASON.COOK_CONFIRMED);
    } else {
      session.state = SESSION_STATE.DONE;
      session.endReason = END_REASON.COOK_CONFIRMED;
      session.endedAt = new Date().toISOString();
    }
  } else if (runtime) {
    session.state = SESSION_STATE.WATCHING;
    runtime.alerted = false;
    broadcast(runtime, "onState", { state: session.state, reason: null });
  } else {
    session.state = SESSION_STATE.WATCHING;
  }

  return { state: session.state };
}

export async function stopSession(sessionId) {
  await wait(200);
  const session = findSession(sessionId);
  const runtime = store.live.get(sessionId);
  if (runtime) {
    finish(runtime, SESSION_STATE.STOPPED, END_REASON.COOK_STOPPED);
  } else {
    session.state = SESSION_STATE.STOPPED;
    session.endReason = END_REASON.COOK_STOPPED;
    session.endedAt = new Date().toISOString();
  }
  return { state: SESSION_STATE.STOPPED };
}

export async function nudge(deltaDeg) {
  await wait(180);
  if (!store.online) {
    throw new ApiError(
      ERROR_CODE.DEVICE_OFFLINE,
      "Stove device is offline. Try again when it is back.",
    );
  }
  store.knobAngle = Math.max(0, Math.min(180, store.knobAngle + deltaDeg));
  return { knobAngle: store.knobAngle };
}

export async function saveConfig(patch) {
  await wait(220);
  store.stove = { ...store.stove, ...patch };
  return { ...store.stove };
}

export async function subscribePush() {
  await wait(120);
  return { ok: true };
}

/** Minimal stand-in for a Socket.IO connection to the session room. */
export function openMockSession(sessionId, handlers = {}) {
  const timers = [];
  const runtime = store.live.get(sessionId);

  timers.push(setTimeout(() => handlers.onConnect?.(), 120));

  if (runtime) {
    runtime.subscribers.add(handlers);
    timers.push(
      setTimeout(() => {
        handlers.onState?.({
          state: runtime.session.state,
          reason: runtime.session.endReason,
        });
        handlers.onKnob?.({ angle: store.knobAngle, ok: true });
        handlers.onTelemetry?.(store.lastTelemetry);
      }, 220),
    );
  }

  return {
    close() {
      timers.forEach(clearTimeout);
      runtime?.subscribers.delete(handlers);
    },
  };
}
