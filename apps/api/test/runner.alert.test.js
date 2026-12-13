// ALERT confidence: the saved Event payload and the Socket.IO alert must agree.
import test from "node:test";
import assert from "node:assert/strict";

import { latestConfidence, raiseAlert } from "../src/services/runner.js";
import { evaluate } from "../src/rules/engine.js";

const SESSION_ID = "6b1d1459c3a4b5d6e7f80912";

const session = (over = {}) => ({
  _id: SESSION_ID,
  stoveId: "stove-01",
  mode: "ONION",
  state: "ALERTED",
  recentStages: [],
  ...over,
});

// Captures what the runner saves and what it pushes to the session room.
function recorder(frameUrl = null) {
  const calls = { saved: [], emitted: [] };

  return {
    calls,
    deps: {
      createEvent: async (doc) => {
        calls.saved.push(doc);
        return { _id: "alert-1", frameUrl };
      },
      send: (room, event, data) => calls.emitted.push({ room, event, data }),
    },
  };
}

const amber = (over = {}) => ({
  type: "ALERT",
  level: "AMBER",
  stage: "GOLDEN",
  message: "Onions are golden.",
  ...over,
});

// ---- Confidence lookup ----

test("latestConfidence takes the latest recentStages record for that stage", () => {
  const recentStages = [
    { stage: "GOLDEN", confidence: 0.66 },
    { stage: "BROWN", confidence: 0.9 },
    { stage: "GOLDEN", confidence: 0.92 },
  ];

  assert.equal(latestConfidence(recentStages, "GOLDEN"), 0.92);
  assert.equal(latestConfidence(recentStages, "BROWN"), 0.9);
});

test("latestConfidence is null without a stage, a match or a confidence", () => {
  const recentStages = [{ stage: "GOLDEN", confidence: 0.8 }, { stage: "BROWN" }];

  assert.equal(latestConfidence(recentStages, null), null);
  assert.equal(latestConfidence(recentStages, undefined), null);
  assert.equal(latestConfidence(recentStages, "SMOKE"), null);
  assert.equal(latestConfidence(recentStages, "BROWN"), null);
  assert.equal(latestConfidence([], "GOLDEN"), null);
  assert.equal(latestConfidence(undefined, "GOLDEN"), null);
});

test("latestConfidence keeps a confidence of 0", () => {
  assert.equal(latestConfidence([{ stage: "NO_PAN", confidence: 0 }], "NO_PAN"), 0);
});

// ---- Saved ALERT event ----

test("ALERT saves confidence in the payload with every existing field", async () => {
  const { calls, deps } = recorder();

  await raiseAlert(session({ recentStages: [{ stage: "GOLDEN", confidence: 0.91 }] }), amber(), deps);

  assert.equal(calls.saved.length, 1);
  assert.equal(calls.saved[0].type, "ALERT");
  assert.equal(calls.saved[0].sessionId, SESSION_ID);
  assert.deepEqual(calls.saved[0].payload, {
    level: "AMBER",
    stage: "GOLDEN",
    message: "Onions are golden.",
    confidence: 0.91,
  });
});

test("ALERT saves confidence null when the stage has no matching frame", async () => {
  const { calls, deps } = recorder();

  await raiseAlert(session({ recentStages: [{ stage: "GOLDEN", confidence: 0.9 }] }), amber({ stage: null }), deps);
  assert.equal(calls.saved[0].payload.confidence, null);

  const missing = recorder();
  const { stage, ...withoutStage } = amber();
  await raiseAlert(session(), withoutStage, missing.deps);
  assert.equal(missing.calls.saved[0].payload.confidence, null);
  assert.equal(missing.calls.saved[0].payload.level, "AMBER");
});

// ---- Socket.IO alert ----

test("ALERT socket payload carries the same confidence as the saved event", async () => {
  const { calls, deps } = recorder();

  await raiseAlert(session({ recentStages: [{ stage: "GOLDEN", confidence: 0.91 }] }), amber(), deps);

  assert.equal(calls.emitted.length, 1);
  const [{ room, event, data }] = calls.emitted;

  assert.equal(room, SESSION_ID);
  assert.equal(event, "alert");
  assert.deepEqual(data, {
    alertId: "alert-1",
    level: "AMBER",
    stage: "GOLDEN",
    message: "Onions are golden.",
    confidence: 0.91,
    frameUrl: null,
  });
  assert.deepEqual(data.confidence, calls.saved[0].payload.confidence);
});

test("ALERT socket payload keeps frameUrl from the saved event", async () => {
  const { calls, deps } = recorder("https://cdn.example/frame.jpg");

  await raiseAlert(session({ recentStages: [{ stage: "GOLDEN", confidence: 0.7 }] }), amber(), deps);

  assert.equal(calls.emitted[0].data.frameUrl, "https://cdn.example/frame.jpg");
  assert.equal(calls.emitted[0].data.alertId, "alert-1");
});

// ---- Engine contract ----

test("a red engine alert without a stage is emitted with confidence null", async () => {
  const { calls, deps } = recorder();

  await raiseAlert(
    session({ mode: "MILK", state: "WATCHING" }),
    { type: "ALERT", level: "RED", stage: null, message: "Smoke from the pan. Turning the gas off." },
    deps
  );

  assert.equal(calls.saved[0].payload.confidence, null);
  assert.equal(calls.emitted[0].data.confidence, null);
  assert.equal(calls.emitted[0].data.level, "RED");
});

test("an engine call-back alert gets the confidence of the matching frame", async () => {
  const recentStages = [
    { stage: "GOLDEN", confidence: 0.65 },
    { stage: "GOLDEN", confidence: 0.88 },
  ];
  const s = session({ mode: "ONION", state: "WATCHING", recentStages });

  const { newState, actions } = evaluate(
    { ...s, sessionId: SESSION_ID, startedAt: 0, now: 0, ackTimeoutMs: 5000 },
    { type: "STAGE", stage: "GOLDEN", confidence: 0.88 }
  );

  assert.equal(newState, "ALERTED");
  assert.equal(actions.length, 1);
  assert.equal(actions[0].type, "ALERT");

  const { calls, deps } = recorder();
  await raiseAlert(s, actions[0], deps);

  assert.equal(calls.saved[0].payload.confidence, 0.88);
  assert.equal(calls.emitted[0].data.confidence, 0.88);
  assert.equal(calls.emitted[0].data.stage, "GOLDEN");
});
