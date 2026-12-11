/**
 * Whistle detector tuning, in one place. These are the values the browser
 * whistle detector runs on; Fatima will supply the final numbers, so change
 * them here only.
 */
export const WHISTLE_CONFIG = {
  /** AnalyserNode FFT size. */
  FFT_SIZE: 2048,
  /** Band that a pressure-cooker whistle lives in, in Hz. */
  BAND_MIN_HZ: 1500,
  BAND_MAX_HZ: 5000,
  /** Ambient baseline is measured over the first 10 s of the session. */
  BASELINE_MS: 10_000,
  /** Trigger when band energy > baseline mean + 4 x standard deviation. */
  SIGMA_MULTIPLIER: 4,
  /** The band has to stay above the threshold this long to count. */
  MIN_DURATION_MS: 600,
  /** Nothing counts for 3 s after a whistle. */
  COOLDOWN_MS: 3000,
  /** How often the band is sampled while listening. */
  SAMPLE_INTERVAL_MS: 50,
};
