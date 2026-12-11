// Pehredaar shared constants. Source of truth: docs/API_CONTRACT.md. Do not edit without Ilma's approval.

export const Mode = Object.freeze({ MILK: "MILK", PRESSURE_COOKER: "PRESSURE_COOKER", ONION: "ONION", MASALA: "MASALA", SIMMER: "SIMMER" });
export const SessionState = Object.freeze({ WATCHING: "WATCHING", ALERTED: "ALERTED", ACTING: "ACTING", FAILED: "FAILED", DONE: "DONE", STOPPED: "STOPPED" });
export const CommandAction = Object.freeze({ OFF: "OFF", LOW: "LOW", SET: "SET" });
export const EventType = Object.freeze({ STAGE: "STAGE", ALERT: "ALERT", COMMAND: "COMMAND", ACK: "ACK", WHISTLE: "WHISTLE", TELEMETRY_SPIKE: "TELEMETRY_SPIKE", FEEDBACK: "FEEDBACK", STATE: "STATE" });
export const Verdict = Object.freeze({ CONFIRM: "CONFIRM", NOT_YET: "NOT_YET", WRONG: "WRONG" });
export const EndReason = Object.freeze({ AUTO_OFF: "AUTO_OFF", COOK_CONFIRMED: "COOK_CONFIRMED", COOK_STOPPED: "COOK_STOPPED", DEVICE_FAILED: "DEVICE_FAILED" });
export const ErrorCode = Object.freeze({ VALIDATION_ERROR: "VALIDATION_ERROR", NOT_FOUND: "NOT_FOUND", VISION_TIMEOUT: "VISION_TIMEOUT", DEVICE_OFFLINE: "DEVICE_OFFLINE", INTERNAL: "INTERNAL" });
export const AlertLevel = Object.freeze({ RED: "RED", AMBER: "AMBER" });

export const Stage = Object.freeze({
  MILK: Object.freeze(["CALM", "STEAMING", "RISING", "NEAR_RIM"]),
  ONION: Object.freeze(["RAW", "TRANSLUCENT", "GOLDEN", "BROWN", "BURNT"]),
  MASALA: Object.freeze(["RAW", "COOKING", "OIL_SEPARATING"]),
  ANY: Object.freeze(["SMOKE", "NO_PAN", "UNKNOWN"]),
});

export const DeviceStatus = Object.freeze({ ONLINE: "online", OFFLINE: "offline" });

// MQTT topics: pehredaar/{stoveId}/<name>
export const MQTT_PREFIX = "pehredaar";
export const topic = (stoveId, name) => `${MQTT_PREFIX}/${stoveId}/${name}`;
export const TOPICS = Object.freeze(["telemetry", "command", "ack", "config", "status"]);

// Default knob angles (Wokwi and first boot); calibration replaces them
export const DEFAULT_ANGLES = Object.freeze({ off: 0, low: 45, start: 90 });
