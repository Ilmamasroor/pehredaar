/**
 * Every enum the Core API and the socket speak. Values are UPPER_SNAKE and are
 * used verbatim on the wire - never translate them, only their labels.
 */

export const MODE = {
  MILK: "MILK",
  PRESSURE_COOKER: "PRESSURE_COOKER",
  ONION: "ONION",
  MASALA: "MASALA",
  SIMMER: "SIMMER",
};

export const SESSION_STATE = {
  WATCHING: "WATCHING",
  ALERTED: "ALERTED",
  ACTING: "ACTING",
  FAILED: "FAILED",
  DONE: "DONE",
  STOPPED: "STOPPED",
};

export const STAGE = {
  MILK: {
    CALM: "CALM",
    STEAMING: "STEAMING",
    RISING: "RISING",
    NEAR_RIM: "NEAR_RIM",
  },
  ONION: {
    RAW: "RAW",
    TRANSLUCENT: "TRANSLUCENT",
    GOLDEN: "GOLDEN",
    BROWN: "BROWN",
    BURNT: "BURNT",
  },
  MASALA: {
    RAW: "RAW",
    COOKING: "COOKING",
    OIL_SEPARATING: "OIL_SEPARATING",
  },
  ANY: {
    SMOKE: "SMOKE",
    NO_PAN: "NO_PAN",
    UNKNOWN: "UNKNOWN",
  },
};

export const VERDICT = {
  CONFIRM: "CONFIRM",
  NOT_YET: "NOT_YET",
  WRONG: "WRONG",
};

export const END_REASON = {
  AUTO_OFF: "AUTO_OFF",
  COOK_CONFIRMED: "COOK_CONFIRMED",
  COOK_STOPPED: "COOK_STOPPED",
  DEVICE_FAILED: "DEVICE_FAILED",
};

export const ERROR_CODE = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  VISION_TIMEOUT: "VISION_TIMEOUT",
  DEVICE_OFFLINE: "DEVICE_OFFLINE",
  INTERNAL: "INTERNAL",
};

/** Alert level carried by the socket "alert" event. */
export const ALERT_LEVEL = {
  RED: "RED",
  AMBER: "AMBER",
};

/**
 * Units used on the wire, kept next to the enums so no screen has to guess.
 * distanceMm: mm | tempC: C | knobAngle: 0-180 degrees | confidence: 0.00-1.00
 */
export const UNITS = {
  distanceMm: "mm",
  tempC: "C",
  knobAngle: "degrees",
  confidence: "0.00-1.00",
};

/** One seeded stove, no login. */
export const STOVE_ID = "stove-01";

/** Modes the device can turn the gas off for (badge in the mode picker). */
export const AUTO_OFF_MODES = [MODE.MILK, MODE.PRESSURE_COOKER, MODE.SIMMER];

/** Modes where the camera loop runs. PRESSURE_COOKER and SIMMER send no frames. */
export const FRAME_MODES = [MODE.MILK, MODE.ONION, MODE.MASALA];

/** Session states where nothing more will happen on the server. */
export const TERMINAL_STATES = [
  SESSION_STATE.DONE,
  SESSION_STATE.STOPPED,
  SESSION_STATE.FAILED,
];
