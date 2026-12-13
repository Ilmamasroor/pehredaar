import { WHISTLE_CONFIG } from "../config/whistle.js";

const EPS = 1e-20;

/** Mean squared value of the Blackman window an AnalyserNode applies. */
const BLACKMAN_POWER = 0.3046;

/** A floor below this can never change a decision, given ABS_MIN_BAND_DB. */
const FLOOR_MIN_DB = -60;

/** A longer pause between samples means the page slept; drop the burst. */
const MAX_SAMPLE_GAP_MS = 400;

const toDb = (power) => 10 * Math.log10(power + EPS);

/** Linear-interpolated percentile, the same as numpy's default. */
function percentile(values, percent) {
  const sorted = [...values].sort((a, b) => a - b);
  const position = ((sorted.length - 1) * percent) / 100;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

/**
 * Band level, high-to-low difference, band share and flatness of one frame.
 * Levels are rescaled from AnalyserNode dBFS to the power scale the thresholds
 * were tuned on, so ABS_MIN_BAND_DB means the same thing here.
 */
export function frameFeatures(bins, sampleRate, config = WHISTLE_CONFIG) {
  const fftSize = bins.length * 2;
  const hzPerBin = sampleRate / fftSize;
  const scale = fftSize / BLACKMAN_POWER;
  let band = 0;
  let low = 0;
  let total = 0;
  let logSum = 0;
  let count = 0;

  for (let bin = 1; bin < bins.length; bin += 1) {
    const hz = bin * hzPerBin;
    if (hz < config.LOW_MIN_HZ) continue;
    if (hz > config.TOTAL_MAX_HZ) break;
    // A silent bin is -Infinity dB, which is a power of exactly 0.
    const power = 10 ** (bins[bin] / 10) * scale;
    total += power;
    if (hz < config.LOW_MAX_HZ) low += power;
    if (hz >= config.BAND_MIN_HZ && hz <= config.BAND_MAX_HZ) {
      band += power;
      logSum += Math.log(power + EPS);
      count += 1;
    }
  }

  return {
    bandDb: toDb(band),
    highToLowDb: toDb(band) - toDb(low),
    bandRatio: band / (total + EPS),
    flatness: count === 0 ? 0 : Math.exp(logSum / count) / (band / count + EPS),
  };
}

/**
 * Counts pressure-cooker whistles from AnalyserNode frames. Plain logic with
 * no browser API: call push() for every frame with the time in ms.
 */
export function createWhistleDetector(config = WHISTLE_CONFIG) {
  const warmupEnd = config.STARTUP_SKIP_MS + config.WARMUP_MS;
  let startedAt = null;
  let lastAt = null;
  let history = [];
  let floor = null;
  let burst = null; // { startedAt, lastActiveAt, active, counted }
  let cooldownUntil = -Infinity;

  const closeBurst = () => {
    if (burst?.counted) {
      cooldownUntil = burst.lastActiveAt + config.COOLDOWN_MS;
    }
    burst = null;
  };

  return {
    push(bins, sampleRate, now) {
      if (startedAt === null) startedAt = now;
      if (lastAt !== null && now - lastAt > MAX_SAMPLE_GAP_MS) closeBurst();
      lastAt = now;

      const elapsed = now - startedAt;
      const progress = Math.min(1, elapsed / warmupEnd);
      const idle = { whistle: false, level: 0, progress };
      if (elapsed < config.STARTUP_SKIP_MS) return idle;

      const frame = frameFeatures(bins, sampleRate, config);
      const { bandDb } = frame;
      history.push({ at: now, db: Math.max(bandDb, FLOOR_MIN_DB) });
      history = history.filter(
        (entry) => now - entry.at < config.BASELINE_WINDOW_MS,
      );
      if (elapsed < warmupEnd) return idle;

      const levels = history.map((entry) => entry.db);
      if (floor === null) floor = percentile(levels, 50);
      const quiet = percentile(levels, config.BASELINE_PERCENTILE);
      const weight = quiet < floor ? 0.5 : config.BASELINE_ALPHA;
      floor += weight * (quiet - floor);

      const snr = bandDb - floor;
      const loudEnough = bandDb >= config.ABS_MIN_BAND_DB;
      const active = burst?.active
        ? loudEnough && snr >= config.RELEASE_SNR_DB
        : loudEnough &&
          snr >= config.TRIGGER_SNR_DB &&
          frame.highToLowDb >= config.MIN_HIGH_TO_LOW_DB &&
          frame.bandRatio >= config.MIN_ACTIVE_RATIO &&
          frame.flatness >= config.MIN_BAND_FLATNESS;

      let whistle = false;
      if (active) {
        if (burst && now - burst.lastActiveAt > config.MERGE_GAP_MS) {
          closeBurst();
        }
        if (!burst) burst = { startedAt: now, counted: false };
        burst.active = true;
        burst.lastActiveAt = now;
        // Count once, as soon as the burst is long enough to be a whistle.
        if (
          !burst.counted &&
          burst.startedAt >= cooldownUntil &&
          now - burst.startedAt >= config.MIN_DURATION_MS
        ) {
          burst.counted = true;
          whistle = true;
        }
      } else if (burst) {
        burst.active = false;
        if (now - burst.lastActiveAt > config.MERGE_GAP_MS) closeBurst();
      }

      return {
        whistle,
        level: Math.max(0, Math.min(1, snr / config.TRIGGER_SNR_DB)),
        progress,
      };
    },
  };
}
