
import crypto from "node:crypto";

import Session from "../models/Session.js";
import Stove from "../models/Stove.js";
import Event from "../models/Event.js";

import { evaluate } from "../rules/engine.js";
import { env } from "../config/env.js";
import { ApiError } from "../middleware/errorHandler.js";
import { publish } from "../mqtt/client.js";
import { emit } from "../socket/index.js";

const ACTIVE = ["WATCHING", "ALERTED", "ACTING"];
const SAVED = new Set(["STAGE", "WHISTLE", "FEEDBACK", "ACK", "STOP"]);
const ACK_TIMEOUT_MS = Number(env.ACK_TIMEOUT_MS) || 5000;

export const lastFrames = new Map();
export const lastTelemetry = new Map();

// One queue per session, so a frame, a tick and an ack never race.
const locks = new Map();

export function withLock(id, fn) {
  const key = String(id);
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.then(fn);
  const tail = run.catch(() => {});

  locks.set(key, tail);
  tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });

  return run;
}

export function handleEvent(sessionId, event) {
  return withLock(sessionId, () => processEvent(sessionId, event));
}

// Publish complete stove configuration.
export function publishConfig(stove) {
  const { offAngle, lowAngle, rimMm, maxTempC } = stove;

  publish(
    `pehredaar/${stove._id}/config`,
    {
      offAngle,
      lowAngle,
      rimMm,
      maxTempC,
      failsafe: true,
      calibration: false,
    },
    { qos: 1, retain: true }
  );
}

function toEngine(s, stove, now) {
  const o = s.toObject({ flattenMaps: true });

  return {
    ...o,
    sessionId: String(s._id),
    startedAt: s.startedAt?.getTime?.(),
    recentStages: (o.recentStages || []).map(({ stage, confidence }) => ({
      stage,
      confidence,
    })),
    now,
    ackTimeoutMs: ACK_TIMEOUT_MS,
    maxTempC: stove?.maxTempC ?? 250,
  };
}

function endReasonFor(state, event) {
  if (state === "FAILED") return "DEVICE_FAILED";
  if (state === "STOPPED") return "COOK_STOPPED";

  return event.type === "FEEDBACK" ? "COOK_CONFIRMED" : "AUTO_OFF";
}

// Confidence of the latest recentStages record for a stage, or null.
export function latestConfidence(recentStages, stage) {
  if (stage == null) return null;

  const records = Array.isArray(recentStages) ? recentStages : [];

  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];

    if (record?.stage !== stage) continue;

    const confidence = record.confidence;

    return typeof confidence === "number" && Number.isFinite(confidence)
      ? confidence
      : null;
  }

  return null;
}

// Save the ALERT and push it to the session room, both with the same confidence.
// Dependencies are injectable so the alert behaviour is testable without a database.
export async function raiseAlert(
  session,
  action,
  { createEvent = (doc) => Event.create(doc), send = emit } = {}
) {
  const { type, ...rest } = action;

  const payload = {
    ...rest,
    confidence: latestConfidence(session.recentStages, action.stage),
  };

  const ev = await createEvent({
    sessionId: session._id,
    type: "ALERT",
    payload,
  });

  send(session._id, "alert", {
    alertId: String(ev._id),
    ...payload,
    frameUrl: ev.frameUrl ?? null,
  });

  return ev;
}

async function runAction(session, a, now) {
  switch (a.type) {
    case "COMMAND": {
      const { type, commandId: given, ...rest } = a;
      const commandId = given ?? crypto.randomUUID();

      publish(
        `pehredaar/${session.stoveId}/command`,
        { commandId, ...rest },
        { qos: 1 }
      );

      const prev = session.pendingCommand;

      session.pendingCommand = {
        commandId,
        sentAt: now,
        retries: given ? (prev?.retries ?? 0) + 1 : 0,
      };
      session.markModified("pendingCommand");

      await Event.create({
        sessionId: session._id,
        type: "COMMAND",
        payload: { commandId, ...rest, retry: Boolean(given) },
      });

      break;
    }

    case "ALERT": {
      await raiseAlert(session, a);

      // TODO: upload lastFrames.get(String(session._id)) to Cloudinary.
      // TODO: send web push.

      break;
    }

    case "SNOOZE": {
      session.snoozedUntil = {
        ...(session.snoozedUntil || {}),
        [a.stage]: a.untilMs,
      };
      session.markModified("snoozedUntil");
      break;
    }

    default:
      console.warn(
        JSON.stringify({
          level: "warn",
          msg: "unknown action",
          type: a.type,
        })
      );
  }
}

async function processEvent(sessionId, event) {
  const session = await Session.findById(sessionId);

  if (!session) {
    throw new ApiError("NOT_FOUND", "Session not found");
  }

  if (!ACTIVE.includes(session.state)) {
    return { session, ended: true };
  }

  const stove = await Stove.findById(session.stoveId);
  const now = Date.now();

  if (event.type === "STAGE") {
    const next = [
      ...(session.recentStages || []),
      { stage: event.stage, confidence: event.confidence },
    ].slice(-3);

    session.recentStages = next;
    session.markModified("recentStages");
  }

  if (event.type === "WHISTLE") {
    session.whistleCount = event.count;
  }

  if (SAVED.has(event.type)) {
    await Event.create({
      sessionId: session._id,
      type: event.type,
      payload: event,
    });
  }

  if (event.type === "ACK") {
    emit(session._id, "knob", {
      angle: event.knobAngle,
      ok: event.ok,
    });
  }

  const { newState, actions = [], reason = "" } = evaluate(
    toEngine(session, stove, now),
    event
  );

  if (
    event.type === "ACK" &&
    event.commandId &&
    session.pendingCommand?.commandId === event.commandId
  ) {
    session.pendingCommand = null;
    session.markModified("pendingCommand");
  }

  for (const action of actions) {
    await runAction(session, action, now);
  }

  const changed = newState && newState !== session.state;

  if (changed) {
    session.state = newState;

    if (["DONE", "STOPPED", "FAILED"].includes(newState)) {
      session.endedAt = new Date();
      session.endReason = endReasonFor(newState, event);
    }
  }

  await session.save();

  if (changed) {
    emit(session._id, "state", {
      state: session.state,
      reason,
    });
  }

  return { session };
}

// Find the active session for a stove.
async function activeSession(stoveId) {
  return Session.findOne({
    stoveId,
    state: { $in: ACTIVE },
  }).sort({ startedAt: -1 });
}

// Handle incoming MQTT messages.
export async function onMqtt(stoveId, kind, p) {
  if (kind === "status") {
    await Stove.updateOne(
      { _id: stoveId },
      { $set: { online: p === "online", lastSeenAt: new Date() } }
    );

    return;
  }

  const session = await activeSession(stoveId);

  if (kind === "telemetry") {
    lastTelemetry.set(stoveId, p);

    await Stove.updateOne(
      { _id: stoveId },
      { $set: { online: true, lastSeenAt: new Date() } }
    );

    if (!session) return;

    emit(session._id, "telemetry", {
      distanceMm: p.distanceMm,
      tempC: p.tempC,
    });

    if (p.knobAngle != null) {
      emit(session._id, "knob", {
        angle: p.knobAngle,
        ok: true,
      });
    }

    await handleEvent(session._id, {
      ...p,
      type: "TELEMETRY",
    });

    return;
  }

  if (kind === "ack") {
    if (!session) {
      console.warn(
        JSON.stringify({
          level: "warn",
          msg: "ack with no active session",
          stoveId,
        })
      );

      return;
    }

    await handleEvent(session._id, {
      type: "ACK",
      ok: p.ok === true,
      knobAngle: p.knobAngle,
      commandId: p.commandId,
      error: p.error,
      reason: p.reason,
    });
  }
}

// Process active sessions every second.
export function startTicker() {
  setInterval(async () => {
    try {
      const list = await Session.find({
        state: { $in: ACTIVE },
      }).select("_id");

      for (const s of list) {
        handleEvent(s._id, {
          type: "TICK",
          now: Date.now(),
        }).catch((e) =>
          console.error(
            JSON.stringify({
              level: "error",
              msg: "tick failed",
              err: e.message,
            })
          )
        );
      }
    } catch (e) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "ticker failed",
          err: e.message,
        })
      );
    }
  }, 1000);
}
