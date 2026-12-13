/**
 * Display helpers. Times are always shown in IST, 12-hour, e.g. "6:42 PM".
 */

const IST = "Asia/Kolkata";

const TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: IST,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  day: "numeric",
  month: "short",
});

const DATE_WITH_DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  weekday: "short",
  day: "numeric",
  month: "short",
});

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "6:42 PM" */
export function formatISTTime(value) {
  const date = toDate(value);
  return date ? TIME.format(date) : "--";
}

/** "12 Dec" */
export function formatISTDate(value) {
  const date = toDate(value);
  return date ? DATE.format(date) : "--";
}

/** "Fri, 12 Dec" */
export function formatISTDay(value) {
  const date = toDate(value);
  return date ? DATE_WITH_DAY.format(date) : "--";
}

/** Live timer: "4:05" under an hour, "1:04:05" above. */
export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/** Summary duration: "4 min 05 s". */
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes === 0) return `${seconds} s`;
  return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
}

/** Confidence is 0.00-1.00 on the wire, shown as a whole percentage. */
export function formatConfidence(confidence) {
  if (typeof confidence !== "number" || Number.isNaN(confidence)) return "--";
  return `${Math.round(confidence * 100)}%`;
}

/** Knob angle is 0-180 degrees. */
export function formatAngle(angle) {
  if (typeof angle !== "number" || Number.isNaN(angle)) return "--";
  return `${Math.round(angle)}\u00b0`;
}

export function formatTemperature(tempC) {
  if (typeof tempC !== "number" || Number.isNaN(tempC)) return "--";
  return `${Math.round(tempC)} C`;
}

export function formatDistance(distanceMm) {
  if (typeof distanceMm !== "number" || Number.isNaN(distanceMm)) return "--";
  return `${Math.round(distanceMm)} mm`;
}

/** "3 minutes ago" / "just now" for the last session line on Home. */
export function formatRelative(value, now = Date.now()) {
  const date = toDate(value);
  if (!date) return "--";
  const diff = now - date.getTime();
  if (diff < 60_000) return "just now";
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function elapsedMs(startedAt, endedAt, now = Date.now()) {
  const start = toDate(startedAt);
  if (!start) return 0;
  const end = toDate(endedAt);
  return Math.max(0, (end ? end.getTime() : now) - start.getTime());
}
