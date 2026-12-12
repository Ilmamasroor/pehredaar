// Owner: Ilma. Pure function — no MQTT, database or Socket.IO in here.
// Contract: docs/API_CONTRACT.md section 8.
// evaluate(session, event) -> { newState, actions, reason }
//
// Never mutates its inputs and never reads the clock: the time is event.now, else session.now.
// The only command it can emit is OFF, so it can never turn the knob up.

import {
  AlertLevel,
  CommandAction,
  EventType,
  Mode,
  SessionState,
  Stage,
  Verdict,
} from "../../../../shared/constants/constants.js";

const [, , , NEAR_RIM] = Stage.MILK;
const [, , GOLDEN, BROWN] = Stage.ONION;
const [, , OIL_SEPARATING] = Stage.MASALA;
const [SMOKE, NO_PAN] = Stage.ANY;

const LOCAL_FAILSAFE = "LOCAL_FAILSAFE";
const TERMINAL = [SessionState.DONE, SessionState.FAILED, SessionState.STOPPED];
const MAX_RETRIES = 2;
const DEFAULT_ACK_TIMEOUT_MS = 5000;
const DEFAULT_MAX_TEMP_C = 250;
const SNOOZE_MS = { [Verdict.NOT_YET]: 60_000, [Verdict.WRONG]: 120_000 };

// Call-back stages per mode: AMBER only, never a command
const CALL_BACKS = {
  [Mode.ONION]: [
    { stage: GOLDEN, confidence: 0.65, frames: 2, message: "Onions are golden." },
    { stage: BROWN, confidence: 0.65, frames: 1, message: "Onions are turning brown." },
  ],
  [Mode.MASALA]: [
    { stage: OIL_SEPARATING, confidence: 0.65, frames: 2, message: "Oil is separating from the masala." },
  ],
};

const toMs = (time) => new Date(time).getTime(); // accepts epoch ms, ISO string or Date

const result = (newState, reason, actions = []) => ({ newState, actions, reason });
const alert = (level, stage, message) => ({ type: EventType.ALERT, level, stage, message });
const command = (reason) => ({ type: EventType.COMMAND, action: CommandAction.OFF, reason });

function turnOff(reason, stage, message) {
  const actions = [command(reason)];
  if (message) actions.push(alert(AlertLevel.RED, stage, message));
  return result(SessionState.ACTING, reason, actions);
}

// True if this STAGE event and the frames before it all show `stage`.
// Express has already appended the event to recentStages.
function seen(session, event, stage, confidence, frames) {
  if (event.stage !== stage) return false;
  const recent = frames === 1 ? [event] : (session.recentStages ?? []).slice(-frames);
  return recent.length === frames && recent.every((f) => f.stage === stage && f.confidence >= confidence);
}

function onStage(session, event, now) {
  const unchanged = result(session.state, "no rule matched");
  if (now < session.snoozedUntil?.[event.stage]) return result(session.state, `${event.stage} is snoozed`);

  if (seen(session, event, SMOKE, 0.6, 2)) {
    return turnOff(SMOKE, SMOKE, "Smoke from the pan. Turning the gas off.");
  }
  if (session.mode === Mode.MILK && seen(session, event, NEAR_RIM, 0.7, 2)) {
    return turnOff("MILK_NEAR_RIM", NEAR_RIM, "Milk was about to boil over. Gas turned off.");
  }

  // AMBER only from WATCHING, so an unanswered alert is not repeated on every frame
  if (session.state !== SessionState.WATCHING) return unchanged;

  const callBack = seen(session, event, NO_PAN, 0, 3)
    ? { stage: NO_PAN, message: "Is the pot on the stove?" }
    : CALL_BACKS[session.mode]?.find((r) => seen(session, event, r.stage, r.confidence, r.frames));
  if (!callBack) return unchanged;
  return result(SessionState.ALERTED, `${callBack.stage} detected`, [
    alert(AlertLevel.AMBER, callBack.stage, callBack.message),
  ]);
}

function onTelemetry(session, event) {
  if (event.tempC > (session.maxTempC ?? DEFAULT_MAX_TEMP_C)) {
    return turnOff("MAX_TEMP", null, "The pan is too hot. Turning the gas off.");
  }
  // Round 2 rule: applies only when Express puts rimMm on the session
  if (session.mode === Mode.MILK && event.distanceMm <= session.rimMm) {
    return turnOff("MILK_RIM_DISTANCE");
  }
  return result(session.state, "no rule matched");
}

function onWhistle(session) {
  const { mode, whistleCount, targetWhistles } = session;
  if (mode === Mode.PRESSURE_COOKER && targetWhistles > 0 && whistleCount >= targetWhistles) {
    return turnOff("WHISTLE_TARGET", null, `${whistleCount} whistles done. Turning the gas off.`);
  }
  return result(session.state, "no rule matched");
}

const turnOffByHand = (reason) =>
  result(SessionState.FAILED, reason, [alert(AlertLevel.RED, null, "Turn the gas off now")]);

function onTick(session, now) {
  const pending = session.pendingCommand;
  if (pending) {
    const timeout = session.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;
    if (!(now - toMs(pending.sentAt) > timeout)) return result(session.state, "waiting for ack");
    if (pending.retries < MAX_RETRIES) {
      return result(session.state, "ack timeout, retrying", [
        { ...command("ACK_TIMEOUT"), commandId: pending.commandId },
      ]);
    }
    return turnOffByHand("no ack after retries");
  }

  const timerDone =
    session.mode === Mode.SIMMER &&
    session.state !== SessionState.ACTING &&
    session.timerMin > 0 &&
    now - toMs(session.startedAt) >= session.timerMin * 60_000;
  return timerDone ? turnOff("SIMMER_TIMER") : result(session.state, "no rule matched");
}

function onAck(session, event) {
  if (event.reason === LOCAL_FAILSAFE) {
    return result(SessionState.DONE, LOCAL_FAILSAFE, [
      alert(AlertLevel.RED, null, "Pehredaar turned your gas off"),
    ]);
  }
  const matches = event.commandId && event.commandId === session.pendingCommand?.commandId;
  if (!matches) return result(session.state, "ack does not match");
  return event.ok
    ? result(SessionState.DONE, "knob confirmed off")
    : turnOffByHand("command rejected by device");
}

function onFeedback(session, event, now) {
  const alerted = session.state === SessionState.ALERTED;
  if (event.verdict === Verdict.CONFIRM) {
    return result(alerted ? SessionState.DONE : session.state, "cook confirmed");
  }
  const duration = SNOOZE_MS[event.verdict];
  if (!duration) return result(session.state, "unknown verdict");
  const actions = event.stage ? [{ type: "SNOOZE", stage: event.stage, untilMs: now + duration }] : [];
  return result(alerted ? SessionState.WATCHING : session.state, `cook said ${event.verdict}`, actions);
}

export function evaluate(session, event) {
  if (TERMINAL.includes(session.state)) return result(session.state, "session has ended");

  const now = event.now ?? session.now;
  // Sensor triggers do nothing while ACTING: the command is already on its way
  const acting = session.state === SessionState.ACTING;
  const ignored = result(session.state, "already turning off");

  switch (event.type) {
    case "STOP":
      return result(SessionState.STOPPED, "cook stopped");
    case EventType.ACK:
      return onAck(session, event);
    case EventType.FEEDBACK:
      return onFeedback(session, event, now);
    case "TICK":
      return onTick(session, now);
    case "STAGE":
      return acting ? ignored : onStage(session, event, now);
    case "TELEMETRY":
      return acting ? ignored : onTelemetry(session, event);
    case EventType.WHISTLE:
      return acting ? ignored : onWhistle(session);
    default:
      return result(session.state, "unknown event");
  }
}
