// One or more tests per row of API_CONTRACT.md section 8, plus session behaviour.
import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/rules/engine.js";

const NOW = 1_765_459_200_000;

// Frozen, so any mutation by the engine throws
function freeze(value) {
  if (value && typeof value === "object") Object.values(value).forEach(freeze);
  return Object.freeze(value);
}

const session = (over = {}) => freeze({
  sessionId: "s1", stoveId: "stove-01", mode: "MILK", state: "WATCHING",
  targetWhistles: null, whistleCount: 0, timerMin: null, startedAt: NOW,
  recentStages: [], snoozedUntil: {}, pendingCommand: null, ackTimeoutMs: 5000, now: NOW,
  ...over,
});

// Builds the STAGE event and the recentStages Express would have after appending it
function frames(over, ...list) {
  const recentStages = list.map(([stage, confidence]) => ({ stage, confidence }));
  return evaluate(session({ ...over, recentStages }), freeze({ type: "STAGE", ...recentStages.at(-1) }));
}

const types = (r) => r.actions.map((a) => a.type);
const assertOff = (r, { alert = true } = {}) => {
  assert.equal(r.newState, "ACTING");
  assert.deepEqual(types(r), alert ? ["COMMAND", "ALERT"] : ["COMMAND"]);
  assert.equal(r.actions[0].action, "OFF");
  assert.equal(r.actions[0].commandId, undefined);
  if (alert) assert.equal(r.actions[1].level, "RED");
};
const assertAmber = (r, stage) => {
  assert.equal(r.newState, "ALERTED");
  assert.deepEqual(types(r), ["ALERT"]);
  assert.equal(r.actions[0].level, "AMBER");
  assert.equal(r.actions[0].stage, stage);
};
const assertNothing = (r, state = "WATCHING") => {
  assert.equal(r.newState, state);
  assert.deepEqual(r.actions, []);
};

// ---- Decision table ----

test("MILK: NEAR_RIM >= 0.70 twice in a row turns off", () => {
  assertOff(frames({}, ["NEAR_RIM", 0.7], ["NEAR_RIM", 0.84]));
});

test("MILK: one frame, low confidence or a gap does nothing", () => {
  assertNothing(frames({}, ["NEAR_RIM", 0.9]));
  assertNothing(frames({}, ["NEAR_RIM", 0.69], ["NEAR_RIM", 0.9]));
  assertNothing(frames({}, ["NEAR_RIM", 0.9], ["RISING", 0.9], ["NEAR_RIM", 0.9]));
});

test("MILK (Round 2): distanceMm < rimMm turns off when rimMm is on the session", () => {
  const at = (distanceMm) => ({ type: "TELEMETRY", distanceMm, tempC: 90, knobAngle: 90 });
  assertOff(evaluate(session({ rimMm: 15 }), at(14)), { alert: false });
  assertNothing(evaluate(session({ rimMm: 15 }), at(15)));
  assertNothing(evaluate(session(), at(14)));
});

test("PRESSURE_COOKER: whistleCount reaching targetWhistles turns off", () => {
  const at = (whistleCount) => evaluate(
    session({ mode: "PRESSURE_COOKER", targetWhistles: 3, whistleCount }),
    { type: "WHISTLE", count: whistleCount },
  );
  assertNothing(at(2));
  assertOff(at(3));
  assertOff(at(4));
});

test("ONION: GOLDEN >= 0.65 twice in a row is an amber call-back", () => {
  assertNothing(frames({ mode: "ONION" }, ["GOLDEN", 0.9]));
  assertAmber(frames({ mode: "ONION" }, ["GOLDEN", 0.65], ["GOLDEN", 0.7]), "GOLDEN");
});

test("ONION: BROWN >= 0.65 once is an amber call-back", () => {
  assertNothing(frames({ mode: "ONION" }, ["BROWN", 0.64]));
  assertAmber(frames({ mode: "ONION" }, ["BROWN", 0.65]), "BROWN");
});

test("MASALA: OIL_SEPARATING >= 0.65 twice in a row is an amber call-back", () => {
  assertNothing(frames({ mode: "MASALA" }, ["OIL_SEPARATING", 0.9]));
  assertAmber(frames({ mode: "MASALA" }, ["OIL_SEPARATING", 0.65], ["OIL_SEPARATING", 0.65]), "OIL_SEPARATING");
});

test("SIMMER: turns off when the timer reaches timerMin", () => {
  const simmer = session({ mode: "SIMMER", timerMin: 10 });
  assertNothing(evaluate(simmer, { type: "TICK", now: NOW + 599_999 }));
  assertOff(evaluate(simmer, { type: "TICK", now: NOW + 600_000 }), { alert: false });
});

test("SIMMER: startedAt may be an ISO string, and session.now is used without event.now", () => {
  const simmer = session({ mode: "SIMMER", timerMin: 1, startedAt: new Date(NOW).toISOString(), now: NOW + 60_000 });
  assertOff(evaluate(simmer, { type: "TICK" }), { alert: false });
});

for (const mode of ["MILK", "PRESSURE_COOKER", "ONION", "MASALA", "SIMMER"]) {
  test(`${mode}: SMOKE >= 0.60 twice in a row turns off`, () => {
    assertNothing(frames({ mode }, ["SMOKE", 0.9]));
    assertOff(frames({ mode }, ["SMOKE", 0.6], ["SMOKE", 0.6]));
  });

  test(`${mode}: tempC above maxTempC turns off`, () => {
    const hot = (tempC) => evaluate(session({ mode, maxTempC: 200 }), { type: "TELEMETRY", distanceMm: 90, tempC, knobAngle: 90 });
    assertNothing(hot(200));
    assertOff(hot(200.1));
  });
}

test("maxTempC defaults to 250 when the session has none", () => {
  const hot = (tempC) => evaluate(session(), { type: "TELEMETRY", distanceMm: 90, tempC, knobAngle: 90 });
  assertNothing(hot(250));
  assertOff(hot(250.1));
});

test("Any: NO_PAN three times in a row asks about the pot", () => {
  assertNothing(frames({}, ["NO_PAN", 0.9], ["NO_PAN", 0.9]));
  const r = frames({}, ["NO_PAN", 0.9], ["NO_PAN", 0.9], ["NO_PAN", 0.9]);
  assertAmber(r, "NO_PAN");
  assert.equal(r.actions[0].message, "Is the pot on the stove?");
});

// ---- Retry and ack ----

const pending = (retries) => session({ state: "ACTING", pendingCommand: { commandId: "c1", sentAt: NOW, retries } });
const tick = (ms) => ({ type: "TICK", now: NOW + ms });

test("TICK: no retry until the ack timeout has passed", () => {
  assertNothing(evaluate(pending(0), tick(5000)), "ACTING");
});

test("TICK: retries with the same commandId while retries < 2", () => {
  for (const retries of [0, 1]) {
    const r = evaluate(pending(retries), tick(5001));
    assert.equal(r.newState, "ACTING");
    assert.deepEqual(types(r), ["COMMAND"]);
    assert.equal(r.actions[0].commandId, "c1");
    assert.equal(r.actions[0].action, "OFF");
  }
});

test("TICK: after 2 retries, red alert and FAILED", () => {
  const r = evaluate(pending(2), tick(5001));
  assert.equal(r.newState, "FAILED");
  assert.deepEqual(types(r), ["ALERT"]);
  assert.equal(r.actions[0].level, "RED");
  assert.equal(r.actions[0].message, "Turn the gas off now");
});

test("ACK: ok with the matching commandId is DONE", () => {
  assertNothing(evaluate(pending(0), { type: "ACK", commandId: "c1", ok: true, knobAngle: 0 }), "DONE");
});

test("ACK: another commandId does not change the session", () => {
  for (const ok of [true, false]) {
    assertNothing(evaluate(pending(0), { type: "ACK", commandId: "c2", ok, knobAngle: 0 }), "ACTING");
  }
});

test("ACK: ok false with the matching commandId is a red alert and FAILED", () => {
  const r = evaluate(pending(0), { type: "ACK", commandId: "c1", ok: false, knobAngle: 45 });
  assert.equal(r.newState, "FAILED");
  assert.deepEqual(types(r), ["ALERT"]);
  assert.equal(r.actions[0].level, "RED");
  assert.equal(r.actions[0].message, "Turn the gas off now");
});

test("ACK: LOCAL_FAILSAFE without commandId is a red alert and DONE", () => {
  for (const state of ["WATCHING", "ALERTED", "ACTING"]) {
    const r = evaluate(session({ state }), { type: "ACK", ok: true, knobAngle: 0, reason: "LOCAL_FAILSAFE" });
    assert.equal(r.newState, "DONE");
    assert.deepEqual(types(r), ["ALERT"]);
    assert.equal(r.actions[0].level, "RED");
    assert.equal(r.actions[0].message, "Pehredaar turned your gas off");
  }
});

// ---- Feedback and snooze ----

const feedback = (verdict, over = {}) =>
  evaluate(session({ mode: "ONION", state: "ALERTED", ...over }), { type: "FEEDBACK", alertId: "a1", verdict, stage: "GOLDEN" });

test("FEEDBACK: NOT_YET snoozes 60 s, WRONG 120 s, both go back to WATCHING", () => {
  for (const [verdict, ms] of [["NOT_YET", 60_000], ["WRONG", 120_000]]) {
    const r = feedback(verdict);
    assert.equal(r.newState, "WATCHING");
    assert.deepEqual(r.actions, [{ type: "SNOOZE", stage: "GOLDEN", untilMs: NOW + ms }]);
  }
});

test("FEEDBACK: CONFIRM is DONE from ALERTED only", () => {
  assertNothing(feedback("CONFIRM"), "DONE");
  assertNothing(feedback("CONFIRM", { state: "ACTING" }), "ACTING");
});

test("snoozed stage is skipped until snoozedUntil, other stages are not", () => {
  const golden = [["GOLDEN", 0.9], ["GOLDEN", 0.9]];
  const snoozedUntil = { GOLDEN: NOW + 1 };
  assertNothing(frames({ mode: "ONION", snoozedUntil }, ...golden));
  assertAmber(frames({ mode: "ONION", snoozedUntil, now: NOW + 1 }, ...golden), "GOLDEN");
  assertAmber(frames({ mode: "ONION", snoozedUntil }, ["BROWN", 0.9]), "BROWN");
});

// ---- States ----

test("an unanswered amber alert is not repeated, but OFF rules still fire", () => {
  const over = { mode: "ONION", state: "ALERTED" };
  assertNothing(frames(over, ["GOLDEN", 0.9], ["GOLDEN", 0.9]), "ALERTED");
  assertOff(frames(over, ["SMOKE", 0.9], ["SMOKE", 0.9]));
});

test("ACTING: further triggers do not send a second command", () => {
  assertNothing(frames({ state: "ACTING" }, ["NEAR_RIM", 0.9], ["NEAR_RIM", 0.9]), "ACTING");
  assertNothing(evaluate(session({ state: "ACTING" }), { type: "TELEMETRY", distanceMm: 0, tempC: 300 }), "ACTING");
  assertNothing(evaluate(session({ state: "ACTING", mode: "SIMMER", timerMin: 1 }), tick(60_000)), "ACTING");
});

test("STOP: any live state goes to STOPPED", () => {
  for (const state of ["WATCHING", "ALERTED", "ACTING"]) {
    assertNothing(evaluate(session({ state }), { type: "STOP" }), "STOPPED");
  }
});

test("DONE, FAILED and STOPPED ignore every event", () => {
  const events = [
    { type: "STOP" },
    { type: "STAGE", stage: "BROWN", confidence: 1 },
    { type: "WHISTLE", count: 9 },
    { type: "TELEMETRY", distanceMm: 0, tempC: 300 },
    { type: "ACK", ok: true, reason: "LOCAL_FAILSAFE" },
    { type: "ACK", ok: true, commandId: "c1" },
    { type: "FEEDBACK", verdict: "NOT_YET", stage: "GOLDEN" },
    tick(10 ** 7),
  ];
  for (const state of ["DONE", "FAILED", "STOPPED"]) {
    for (const event of events) {
      const s = session({ state, pendingCommand: { commandId: "c1", sentAt: NOW, retries: 2 } });
      assertNothing(evaluate(s, event), state);
    }
  }
});

test("ONION and MASALA stages never produce a command", () => {
  for (const [mode, stages] of [["ONION", ["RAW", "TRANSLUCENT", "GOLDEN", "BROWN", "BURNT"]], ["MASALA", ["RAW", "COOKING", "OIL_SEPARATING"]]]) {
    for (const stage of stages) {
      assert.ok(!types(frames({ mode }, [stage, 1], [stage, 1], [stage, 1])).includes("COMMAND"), `${mode} ${stage}`);
    }
  }
});
