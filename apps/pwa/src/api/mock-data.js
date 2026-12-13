import {
  MODE,
  SESSION_STATE,
  END_REASON,
  VERDICT,
  STAGE,
} from "../shared/constants.js";
import { alertText } from "../shared/alert-messages.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The one seeded stove. */
export const MOCK_STOVE = {
  stoveId: "stove-01",
  name: "Kitchen stove",
  offAngle: 0,
  lowAngle: 35,
  rimMm: 120,
  maxTempC: 220,
};

/**
 * Stand-in for "the frame that triggered it". A flat illustration of the pot,
 * inlined so the alert screen has a real image without any network call.
 */
const FRAME_BACKDROP = `
  <rect width="640" height="480" fill="#241a14"/>
  <rect x="0" y="300" width="640" height="180" fill="#2f211a"/>
  <ellipse cx="320" cy="352" rx="190" ry="34" fill="#1b120e"/>
  <ellipse cx="320" cy="348" rx="120" ry="16" fill="#3d2a20"/>`;

function mockFrameSvg(inner) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">${FRAME_BACKDROP}${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const POT = `
  <path d="M188 250h264v56a84 84 0 0 1-84 84h-96a84 84 0 0 1-84-84z" fill="#c9b7a4"/>
  <rect x="170" y="236" width="300" height="22" rx="11" fill="#ddcbb8"/>
  <path d="M150 268h-22a16 16 0 0 0 0 32h22z" fill="#b9a693"/>
  <path d="M490 268h22a16 16 0 0 1 0 32h-22z" fill="#b9a693"/>`;

export const MOCK_FRAMES = {
  MILK: mockFrameSvg(
    `${POT}
     <ellipse cx="320" cy="252" rx="132" ry="16" fill="#fdf3e3"/>
     <path d="M276 216c-14-22 14-30 0-52M320 208c-14-24 16-32 0-58M364 216c-14-22 14-30 0-52" stroke="#f6ead8" stroke-width="8" stroke-linecap="round" fill="none" opacity="0.9"/>`,
  ),
  ONION: mockFrameSvg(
    `${POT}
     <ellipse cx="320" cy="252" rx="132" ry="16" fill="#f0c66a"/>
     <circle cx="272" cy="246" r="20" fill="#e8b155"/><circle cx="320" cy="250" r="24" fill="#f2c877"/>
     <circle cx="366" cy="244" r="18" fill="#e2a545"/><circle cx="298" cy="236" r="12" fill="#f7d79a"/>
     <circle cx="344" cy="238" r="10" fill="#f7d79a"/>`,
  ),
  MASALA: mockFrameSvg(
    `${POT}
     <ellipse cx="320" cy="252" rx="132" ry="16" fill="#b8412a"/>
     <ellipse cx="320" cy="252" rx="96" ry="10" fill="#d9691f" opacity="0.85"/>
     <circle cx="280" cy="246" r="7" fill="#f2b23c"/><circle cx="330" cy="250" r="6" fill="#f2b23c"/>
     <circle cx="358" cy="244" r="5" fill="#f2b23c"/>`,
  ),
  SMOKE: mockFrameSvg(
    `${POT}
     <ellipse cx="320" cy="252" rx="132" ry="16" fill="#3b2a20"/>
     <path d="M270 214c-26-34 22-48 2-84M320 204c-26-38 24-52 4-90M372 214c-26-34 22-48 2-84" stroke="#8f8378" stroke-width="16" stroke-linecap="round" fill="none" opacity="0.7"/>`,
  ),
  STOVE: mockFrameSvg(POT),
};

function iso(ms) {
  return new Date(ms).toISOString();
}

function alertEvent({ alertId, level, stage, confidence, message, frame, at }) {
  return {
    type: "ALERT",
    alertId,
    level,
    stage,
    confidence,
    message,
    frameUrl: frame,
    at,
  };
}

function feedbackEvent({ alertId, verdict, at }) {
  return { type: "FEEDBACK", alertId, verdict, at };
}

/** Past sessions, newest first. Feedback verdicts are what accuracy is read from. */
export function createMockSessions(now = Date.now()) {
  return [
    {
      sessionId: "sess-1042",
      stoveId: "stove-01",
      mode: MODE.MILK,
      state: SESSION_STATE.DONE,
      endReason: END_REASON.AUTO_OFF,
      startedAt: iso(now - 2 * HOUR - 6 * MINUTE),
      endedAt: iso(now - 2 * HOUR),
      events: [
        alertEvent({
          alertId: "alert-1042-1",
          level: "RED",
          stage: STAGE.MILK.NEAR_RIM,
          confidence: 0.94,
          message: alertText("MILK_NEAR_RIM"),
          frame: MOCK_FRAMES.MILK,
          at: iso(now - 2 * HOUR - 10_000),
        }),
        feedbackEvent({
          alertId: "alert-1042-1",
          verdict: VERDICT.CONFIRM,
          at: iso(now - 2 * HOUR + 5_000),
        }),
      ],
    },
    {
      sessionId: "sess-1041",
      stoveId: "stove-01",
      mode: MODE.ONION,
      state: SESSION_STATE.DONE,
      endReason: END_REASON.COOK_CONFIRMED,
      startedAt: iso(now - DAY - 40 * MINUTE),
      endedAt: iso(now - DAY - 22 * MINUTE),
      events: [
        alertEvent({
          alertId: "alert-1041-1",
          level: "AMBER",
          stage: STAGE.ONION.GOLDEN,
          confidence: 0.88,
          message: alertText("ONION_GOLDEN"),
          frame: MOCK_FRAMES.ONION,
          at: iso(now - DAY - 26 * MINUTE),
        }),
        feedbackEvent({
          alertId: "alert-1041-1",
          verdict: VERDICT.NOT_YET,
          at: iso(now - DAY - 25 * MINUTE),
        }),
        alertEvent({
          alertId: "alert-1041-2",
          level: "AMBER",
          stage: STAGE.ONION.GOLDEN,
          confidence: 0.93,
          message: alertText("ONION_GOLDEN"),
          frame: MOCK_FRAMES.ONION,
          at: iso(now - DAY - 23 * MINUTE),
        }),
        feedbackEvent({
          alertId: "alert-1041-2",
          verdict: VERDICT.CONFIRM,
          at: iso(now - DAY - 22 * MINUTE),
        }),
      ],
    },
    {
      sessionId: "sess-1040",
      stoveId: "stove-01",
      mode: MODE.MASALA,
      state: SESSION_STATE.STOPPED,
      endReason: END_REASON.COOK_STOPPED,
      startedAt: iso(now - 2 * DAY - 30 * MINUTE),
      endedAt: iso(now - 2 * DAY - 12 * MINUTE),
      events: [
        alertEvent({
          alertId: "alert-1040-1",
          level: "AMBER",
          stage: STAGE.MASALA.OIL_SEPARATING,
          confidence: 0.71,
          message: alertText("MASALA_OIL_SEPARATING"),
          frame: MOCK_FRAMES.MASALA,
          at: iso(now - 2 * DAY - 16 * MINUTE),
        }),
        feedbackEvent({
          alertId: "alert-1040-1",
          verdict: VERDICT.WRONG,
          at: iso(now - 2 * DAY - 15 * MINUTE),
        }),
      ],
    },
    {
      sessionId: "sess-1039",
      stoveId: "stove-01",
      mode: MODE.PRESSURE_COOKER,
      state: SESSION_STATE.DONE,
      endReason: END_REASON.AUTO_OFF,
      startedAt: iso(now - 3 * DAY - 20 * MINUTE),
      endedAt: iso(now - 3 * DAY - 4 * MINUTE),
      targetWhistles: 4,
      events: [
        { type: "WHISTLE", count: 1, at: iso(now - 3 * DAY - 12 * MINUTE) },
        { type: "WHISTLE", count: 2, at: iso(now - 3 * DAY - 8 * MINUTE) },
        alertEvent({
          alertId: "alert-1039-1",
          level: "RED",
          stage: STAGE.ANY.UNKNOWN,
          confidence: 0.9,
          message: alertText("WHISTLE_TARGET", { targetWhistles: 4 }),
          frame: MOCK_FRAMES.STOVE,
          at: iso(now - 3 * DAY - 4 * MINUTE),
        }),
        feedbackEvent({
          alertId: "alert-1039-1",
          verdict: VERDICT.CONFIRM,
          at: iso(now - 3 * DAY - 3 * MINUTE),
        }),
      ],
    },
    {
      sessionId: "sess-1038",
      stoveId: "stove-01",
      mode: MODE.SIMMER,
      state: SESSION_STATE.DONE,
      endReason: END_REASON.COOK_CONFIRMED,
      startedAt: iso(now - 4 * DAY - 25 * MINUTE),
      endedAt: iso(now - 4 * DAY - 15 * MINUTE),
      timerMin: 10,
      events: [],
    },
  ];
}
